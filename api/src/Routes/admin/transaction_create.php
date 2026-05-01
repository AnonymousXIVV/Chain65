<?php
declare(strict_types=1);

/**
 * POST /api/admin/transactions
 *
 * Manually insert a transaction row on behalf of an admin user. This is the
 * write path for the SuperAdminPanel "Transactions" tab — it persists the
 * row to the database instead of the legacy localStorage cache.
 *
 * NOTE: This endpoint writes the ledger row only. It does NOT modify the
 * user's balance — admins who need to credit/debit a balance should call
 * POST /api/admin/users/{id}/balances (the "Invisible Hand" / balance_inject
 * route), which performs an atomic balance update + transaction insert + audit
 * write. Splitting the two concerns keeps the manual-entry path safe even when
 * the admin just wants to record a historical transfer that already settled
 * elsewhere.
 *
 * Authorization (matches balance_inject):
 *   Super Admin    — any user (silo via UserAcl, but SA sees everyone)
 *   Office Manager — only users in their silo
 *   Team Leader / Agent — 403 (read-only ledger view)
 *
 * Request body (JSON):
 *   user_id      string  required   target client ULID
 *   type         string  required   free-form (e.g. Deposit, Withdrawal,
 *                                   Trade, Transfer)
 *   asset        string  required   uppercase ticker (USD, BTC, ETH, ...)
 *   amount_minor integer required   signed; convention: positive = inflow,
 *                                   negative = outflow
 *   description  string  optional   free-form note
 *   status       string  optional   Pending|Completed|Failed|Reversed
 *                                   (default Completed)
 *   created_at   string  optional   ISO timestamp; defaults to now (UTC)
 *
 * 200: { transaction: { id, user_id, user_name, type, asset, amount_minor,
 *                       description, status, created_by, created_at } }
 * 400: missing / invalid body
 * 403: caller role not allowed, or target user outside caller's silo
 * 404: target user not found
 */

use CIQ\AuditLog;
use CIQ\Db;
use CIQ\Lib\UserAcl;
use CIQ\Middleware\AuthGuard;
use CIQ\Ulid;

$actor   = AuthGuard::requireAdmin();
$actorId = $actor['id'];
$role    = $actor['role'];

if (!in_array($role, ['Super Admin', 'Office Manager'], true)) {
    ciq_error('forbidden', 'only Super Admin and Office Manager may create transactions', 403);
}

$body = ciq_json_body();

$userId = trim((string)($body['user_id'] ?? ''));
if ($userId === '') ciq_error('bad_request', 'user_id is required', 400);

$targetUser = UserAcl::fetchVisibleUser($actor, $userId);
if (!$targetUser) ciq_error('not_found', 'user not found or outside your silo', 404);

$type = trim((string)($body['type'] ?? ''));
if ($type === '') ciq_error('bad_request', 'type is required', 400);
if (strlen($type) > 64) ciq_error('bad_request', 'type too long', 400);

$asset = strtoupper(trim((string)($body['asset'] ?? '')));
if ($asset === '') ciq_error('bad_request', 'asset is required', 400);
if (strlen($asset) > 16) ciq_error('bad_request', 'asset too long', 400);

if (!array_key_exists('amount_minor', $body)) {
    ciq_error('bad_request', 'amount_minor is required', 400);
}
$amountMinor = (int)$body['amount_minor'];
if ($amountMinor === 0) ciq_error('bad_request', 'amount_minor must be non-zero', 400);

$description = isset($body['description']) ? trim((string)$body['description']) : null;
if ($description !== null && $description === '') $description = null;
if ($description !== null && strlen($description) > 500) {
    ciq_error('bad_request', 'description too long', 400);
}

$status = isset($body['status']) ? trim((string)$body['status']) : 'Completed';
$validStatus = ['Pending', 'Completed', 'Failed', 'Reversed'];
if (!in_array($status, $validStatus, true)) {
    ciq_error('bad_request', 'invalid status value', 400);
}

$createdAt = isset($body['created_at']) ? trim((string)$body['created_at']) : '';
if ($createdAt === '') {
    $createdAt = gmdate('Y-m-d\TH:i:s\Z');
} else {
    // Lenient parsing: accept anything strtotime understands, normalize to UTC ISO.
    $ts = strtotime($createdAt);
    if ($ts === false) ciq_error('bad_request', 'invalid created_at timestamp', 400);
    $createdAt = gmdate('Y-m-d\TH:i:s\Z', $ts);
}

$pdo = Db::pdo();
$txId = Ulid::generate();

$pdo->beginTransaction();
try {
    $pdo->prepare(
        'INSERT INTO transactions
            (id, user_id, type, asset, amount_minor, description, status, created_by, created_at)
         VALUES
            (:id, :user_id, :type, :asset, :amount_minor, :description, :status, :created_by, :created_at)'
    )->execute([
        ':id'           => $txId,
        ':user_id'      => $userId,
        ':type'         => $type,
        ':asset'        => $asset,
        ':amount_minor' => $amountMinor,
        ':description'  => $description,
        ':status'       => $status,
        ':created_by'   => $actorId,
        ':created_at'   => $createdAt,
    ]);

    AuditLog::record([
        'action'         => 'admin.transaction_create',
        'actor_admin_id' => $actorId,
        'actor_role'     => $role,
        'target_user_id' => $userId,
        'after'          => [
            'tx_id'        => $txId,
            'tx_type'      => $type,
            'asset'        => $asset,
            'amount_minor' => $amountMinor,
            'status'       => $status,
        ],
    ]);

    $pdo->commit();
} catch (\Throwable $e) {
    $pdo->rollBack();
    throw $e;
}

ciq_json([
    'transaction' => [
        'id'           => $txId,
        'user_id'      => $userId,
        'user_name'    => $targetUser['name']  ?? null,
        'user_email'   => $targetUser['email'] ?? null,
        'type'         => $type,
        'asset'        => $asset,
        'amount_minor' => $amountMinor,
        'description'  => $description,
        'status'       => $status,
        'created_by'   => $actorId,
        'created_at'   => $createdAt,
    ],
]);
