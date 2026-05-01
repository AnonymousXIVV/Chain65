import React, { useState, useContext, useMemo } from 'react';
import { DataContext, NotificationContext } from '../../App';
import { updateTransaction } from '../../data/mockData';
import { createTransactionApi, injectBalance, mapBackendBalances } from '../../adminApi';
import { useConfirmDialog } from '../ConfirmModal/ConfirmModal';

const TXN_TYPES = [
  { value: 'deposit', label: '📥 Deposit' },
  { value: 'withdrawal', label: '📤 Withdrawal' },
  { value: 'trade', label: '🔄 Trade' },
  { value: 'transfer', label: '→ Transfer' },
];

const CURRENCIES = ['USD', 'BTC', 'ETH', 'USDT', 'BNB', 'USDC', 'SOL', 'XRP'];

// Assets the backend `POST /api/admin/users/{id}/balances` endpoint persists
// to the `balances` table. Anything outside this set is recorded as a
// "story-only" transaction via `POST /api/admin/transactions` because there
// is no balance column for it.
const INJECTABLE_ASSETS = new Set(['USD', 'BTC', 'ETH', 'USDT']);

// Multiplier from a display unit to the backend's minor unit, per asset.
// Mirrors the conversions in `mapBackendBalances` (the inverse direction).
const ASSET_MINOR_MULTIPLIER = {
  USD:  100,
  BTC:  1e8,
  ETH:  1e9,
  USDT: 100,
};

const formatLeadName = (lead) => {
  if (!lead) return '';
  if (lead.firstName || lead.lastName) return `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
  return lead.name || lead.email || lead.id;
};

const Transactions = () => {
  const { transactionData, setTransactionData, leads, setLeads, userFees, clientSpecificFees, logAdminAction } = useContext(DataContext);
  const showNotification = useContext(NotificationContext);
  const [confirmDialog, confirm] = useConfirmDialog();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 10;

  // Create-transaction form state
  const [showCreate, setShowCreate] = useState(false);
  const [leadSearch, setLeadSearch] = useState('');
  const [createLeadId, setCreateLeadId] = useState('');
  const [createType, setCreateType] = useState('deposit');
  const [createAmount, setCreateAmount] = useState('');
  const [createCurrency, setCreateCurrency] = useState('USD');
  const [createDate, setCreateDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [createNote, setCreateNote] = useState('');

  const getEffectiveFee = (transaction) => {
    const leadFees = clientSpecificFees?.[transaction.userId];
    const feeKey = transaction.type === 'deposit' ? 'depositFee' : 'withdrawalFee';
    if (leadFees && leadFees[feeKey] !== undefined) return leadFees[feeKey];
    return userFees?.[feeKey] ?? 0;
  };

  // Apply an optimistic status flip, then call the backend. On failure we
  // roll the row back to its previous status so the UI never silently lies
  // about persisted state.
  const applyStatusChange = async (transactionId, nextStatus, action, label) => {
    const txn = transactionData.find(t => t.id === transactionId);
    if (!txn) return;
    const prevStatus = txn.status;

    setTransactionData(prev => prev.map(t =>
      t.id === transactionId ? { ...t, status: nextStatus } : t
    ));

    try {
      const updated = await updateTransaction(transactionId, { status: nextStatus });
      // Reconcile with the canonical row from the server (covers timestamp /
      // server-side coercion). Falls back to the optimistic shape if the
      // backend response is empty for any reason.
      if (updated && updated.id) {
        setTransactionData(prev => prev.map(t => (t.id === transactionId ? { ...t, ...updated } : t)));
      }
      logAdminAction('Admin', action,
        `${label} ${txn.type} transaction ${transactionId} for ${parseFloat(txn.amount || 0).toFixed(2)} ${txn.currency || ''}`.trim());
      showNotification(`Transaction ${label.toLowerCase()}.`, 'success');
    } catch (error) {
      console.error(`[Transactions] failed to ${label.toLowerCase()}`, error);
      setTransactionData(prev => prev.map(t =>
        t.id === transactionId ? { ...t, status: prevStatus } : t
      ));
      showNotification(`Could not ${label.toLowerCase()} transaction: ${error?.message || 'server error'}`, 'error');
    }
  };

  const handleApprove = (transactionId) => applyStatusChange(transactionId, 'completed', 'Approve Transaction', 'Approved');

  const handleReject = async (transactionId) => {
    const ok = await confirm({
      title: 'Reject transaction?',
      message: 'Are you sure you want to reject this transaction? This action cannot be undone.',
      confirmLabel: 'Reject',
      tone: 'danger',
    });
    if (!ok) return;
    applyStatusChange(transactionId, 'failed', 'Reject Transaction', 'Rejected');
  };

  // Lead picker — filter by search
  const matchingLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    const list = leads || [];
    if (!q) return list.slice(0, 12);
    return list.filter(l =>
      (l.firstName || '').toLowerCase().includes(q) ||
      (l.lastName || '').toLowerCase().includes(q) ||
      (l.email || '').toLowerCase().includes(q) ||
      (l.phone || '').toLowerCase().includes(q)
    ).slice(0, 12);
  }, [leads, leadSearch]);

  const selectedLead = useMemo(
    () => (leads || []).find(l => l.id === createLeadId) || null,
    [leads, createLeadId]
  );

  // Selected lead's recent transactions
  const selectedLeadTxns = useMemo(() => {
    if (!createLeadId) return [];
    return (transactionData || [])
      .filter(t => t.userId === createLeadId)
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 5);
  }, [transactionData, createLeadId]);

  // Compute lead's current balance for chosen currency
  const currentBalance = useMemo(() => {
    if (!selectedLead) return null;
    const balances = selectedLead.balances || {};
    const key = createCurrency.toLowerCase();
    const upper = createCurrency.toUpperCase();
    const value = balances[key] ?? balances[upper] ?? balances[createCurrency] ?? 0;
    return Number(value) || 0;
  }, [selectedLead, createCurrency]);

  const handleCreateTransaction = async () => {
    if (!createLeadId) { showNotification('Please pick a lead first.', 'error'); return; }
    const amt = parseFloat(createAmount);
    if (!amt || amt <= 0) { showNotification('Enter a valid amount greater than 0.', 'error'); return; }

    const asset = String(createCurrency || '').toUpperCase();
    const isBalanceMove = (createType === 'deposit' || createType === 'withdrawal')
      && INJECTABLE_ASSETS.has(asset);

    let savedTxn;
    try {
      if (isBalanceMove) {
        // Atomic path: balance_inject writes the balance row, the ledger
        // transaction row, AND the audit-log entry in a single SQL
        // transaction. This is what makes admin balance edits and lead
        // history survive across browsers and admins — there is no longer
        // a localStorage shadow to "remember" them between mounts.
        const multiplier = ASSET_MINOR_MULTIPLIER[asset];
        const minor = Math.round(Math.abs(amt) * multiplier) * (createType === 'withdrawal' ? -1 : 1);
        if (!Number.isFinite(minor) || minor === 0) {
          showNotification('Amount is too small to record at this asset’s precision.', 'error');
          return;
        }

        const result = await injectBalance(createLeadId, {
          asset,
          amount_minor: minor,
          type:         createType === 'deposit' ? 'Deposit' : 'Withdrawal',
          description:  createNote || `Admin ${createType} of ${Math.abs(amt)} ${asset}`,
        });

        // The /balances endpoint returns the raw transaction row without
        // user_name / user_email enrichment, so fill those in from the
        // selected lead before storing it in the admin tx feed.
        const tx = result?.transaction || {};
        savedTxn = {
          id:        tx.id,
          userId:    createLeadId,
          userName:  selectedLead ? formatLeadName(selectedLead) : null,
          userEmail: selectedLead?.email || null,
          type:      String(tx.type || createType).toLowerCase(),
          status:    String(tx.status || 'completed').toLowerCase(),
          amount:    createType === 'withdrawal' ? -Math.abs(amt) : Math.abs(amt),
          currency:  asset,
          note:      tx.description || '',
          date:      tx.created_at || new Date().toISOString(),
          createdAt: tx.created_at || new Date().toISOString(),
          createdBy: null,
        };

        // Reflect the authoritative new balance in the leads list so other
        // panels reading from `leads` see the same numbers immediately.
        if (typeof setLeads === 'function' && result?.balances) {
          const freshDisplay = mapBackendBalances(result.balances);
          setLeads(prev => prev.map(l => l.id === createLeadId
            ? { ...l, balance: result.balances, balances: freshDisplay }
            : l
          ));
        }
      } else {
        // Story-only path for trades, transfers, or unsupported assets
        // (BNB / USDC / SOL / XRP — no column in the balances table).
        // Sign convention: deposits / inbound transfers positive,
        // withdrawals negative. Trades stay positive; the trade leg
        // accounting lives elsewhere in the trades pipeline.
        const signedAmount = createType === 'withdrawal' ? -Math.abs(amt) : Math.abs(amt);
        savedTxn = await createTransactionApi({
          userId:   createLeadId,
          type:     createType,
          amount:   signedAmount,
          currency: asset,
          status:   'completed',
          date:     new Date(createDate).toISOString(),
          note:     createNote || undefined,
        });
      }
    } catch (error) {
      console.error('[Transactions] failed to create transaction', error);
      showNotification(`Could not save transaction: ${error?.message || 'server error'}`, 'error');
      return;
    }

    if (!savedTxn) {
      showNotification('Server returned no transaction row.', 'error');
      return;
    }

    setTransactionData(prev => [savedTxn, ...prev]);

    if (logAdminAction) {
      logAdminAction('Admin', 'Create Transaction',
        `Created ${createType} of ${amt} ${asset} for ${formatLeadName(selectedLead)} (${createLeadId})`);
    }
    showNotification(`Transaction added to ${formatLeadName(selectedLead)}'s account.`, 'success');
    setCreateAmount('');
    setCreateNote('');
  };

  const filteredTransactions = transactionData.filter(transaction => {
    const lead = leads.find(item => item.id === transaction.userId);
    const leadName = lead ? formatLeadName(lead) : '';
    const searchMatch = searchQuery === '' ||
      transaction.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      leadName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      transaction.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      transaction.status.toLowerCase().includes(searchQuery.toLowerCase());

    const typeMatch = typeFilter === 'all' || transaction.type.toLowerCase() === typeFilter;
    const statusMatch = statusFilter === 'all' || transaction.status.toLowerCase() === statusFilter;

    return searchMatch && typeMatch && statusMatch;
  });

  const totalPages = Math.ceil(filteredTransactions.length / rowsPerPage);
  const startIndex = (currentPage - 1) * rowsPerPage;
  const paginatedTransactions = filteredTransactions.slice(startIndex, startIndex + rowsPerPage);

  const handlePageChange = (pageNumber) => {
    setCurrentPage(pageNumber);
  };

  return (
    <div id="transactions-section" className="aax-admin-section">
      {confirmDialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h2>📋 Transactions</h2>
        <button
          className="aax-btn-small"
          onClick={() => setShowCreate(v => !v)}
          style={{
            background: showCreate ? '#444A55' : '#f3ba2f',
            color: showCreate ? '#848E9C' : '#363B44',
            fontWeight: 700,
            padding: '8px 14px',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer',
          }}
        >
          {showCreate ? '✕ Close Create Form' : '➕ Create Transaction'}
        </button>
      </div>

      {showCreate && (
        <div style={{ background: '#363B44', border: '1px solid #444A55', borderRadius: 8, padding: 16, marginTop: 12, marginBottom: 18 }}>
          <h3 style={{ marginTop: 0, color: '#f3ba2f', fontSize: '1rem' }}>Create a Transaction</h3>

          {/* Step 1: Pick lead */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#a3adc0', marginBottom: 4, fontWeight: 600 }}>1. Choose a lead</label>
            <input
              type="search"
              className="aax-search-input"
              placeholder="Search lead by name, email, phone..."
              value={leadSearch}
              onChange={e => setLeadSearch(e.target.value)}
              style={{ width: '100%', maxWidth: 420, marginBottom: 8 }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 130, overflowY: 'auto', background: '#363B44', border: '1px solid #444A55', borderRadius: 6, padding: 8 }}>
              {matchingLeads.length === 0 ? (
                <span style={{ color: '#A8AEB8', fontSize: 12 }}>No matching leads.</span>
              ) : matchingLeads.map(l => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setCreateLeadId(l.id)}
                  style={{
                    padding: '4px 10px', borderRadius: 4, fontSize: 12, cursor: 'pointer',
                    background: createLeadId === l.id ? '#f3ba2f' : '#444A55',
                    color: createLeadId === l.id ? '#363B44' : '#848E9C',
                    border: 'none', fontWeight: createLeadId === l.id ? 600 : 400,
                  }}
                >
                  {formatLeadName(l)}{l.email ? ` · ${l.email}` : ''}
                </button>
              ))}
            </div>
          </div>

          {/* Step 2: Show balance + recent txns + form */}
          {selectedLead && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div style={{ background: '#363B44', border: '1px solid #444A55', borderRadius: 6, padding: 12 }}>
                  <div style={{ fontSize: 11, color: '#a3adc0', fontWeight: 600, textTransform: 'uppercase', marginBottom: 8 }}>Current Balance</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: '#45d2a0' }}>
                    {currentBalance.toLocaleString(undefined, { maximumFractionDigits: 8 })} {createCurrency}
                  </div>
                  <div style={{ fontSize: 11, color: '#A8AEB8', marginTop: 6 }}>
                    All balances:{' '}
                    {Object.keys(selectedLead.balances || {}).length === 0
                      ? 'none'
                      : Object.entries(selectedLead.balances).map(([k, v]) => `${k.toUpperCase()}: ${v}`).join(' · ')}
                  </div>
                </div>
                <div style={{ background: '#363B44', border: '1px solid #444A55', borderRadius: 6, padding: 12 }}>
                  <div style={{ fontSize: 11, color: '#a3adc0', fontWeight: 600, textTransform: 'uppercase', marginBottom: 8 }}>Recent Transactions</div>
                  {selectedLeadTxns.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#A8AEB8' }}>No previous transactions.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                      {selectedLeadTxns.map(t => (
                        <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#848E9C', padding: '4px 6px', background: '#363B44', borderRadius: 3 }}>
                          <span>{TXN_TYPES.find(x => x.value === t.type)?.label || t.type}</span>
                          <span>{parseFloat(t.amount).toFixed(2)} {t.currency}</span>
                          <span style={{ color: '#A8AEB8' }}>{new Date(t.date).toLocaleDateString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#a3adc0', marginBottom: 4 }}>Type</label>
                  <select className="search-dropdown" value={createType} onChange={e => setCreateType(e.target.value)} style={{ width: '100%' }}>
                    {TXN_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#a3adc0', marginBottom: 4 }}>Amount</label>
                  <input
                    type="number" min="0" step="0.0001"
                    className="aax-search-input"
                    placeholder="0.00"
                    value={createAmount}
                    onChange={e => setCreateAmount(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#a3adc0', marginBottom: 4 }}>Currency</label>
                  <select className="search-dropdown" value={createCurrency} onChange={e => setCreateCurrency(e.target.value)} style={{ width: '100%' }}>
                    {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#a3adc0', marginBottom: 4 }}>Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    className="aax-search-input"
                    value={createDate}
                    onChange={e => setCreateDate(e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: 11, color: '#a3adc0', marginBottom: 4 }}>Note (optional)</label>
                <input
                  type="text"
                  className="aax-search-input"
                  placeholder="Any reference / memo"
                  value={createNote}
                  onChange={e => setCreateNote(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  className="aax-btn-small"
                  onClick={() => { setCreateLeadId(''); setCreateAmount(''); setCreateNote(''); }}
                  style={{ background: '#444A55', color: '#848E9C', border: 'none', padding: '8px 14px', borderRadius: 4, cursor: 'pointer' }}
                >
                  Reset
                </button>
                <button
                  className="aax-btn-small btn-success"
                  onClick={handleCreateTransaction}
                  style={{ fontWeight: 700, padding: '8px 18px' }}
                >
                  ✅ Add Transaction
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="search-container">
        <input
          type="search"
          id="transaction-search"
          className="aax-search-input"
          placeholder="🔍 Search transactions..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <select id="transaction-type-filter" className="search-dropdown" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="all">All Types</option>
          <option value="deposit">📥 Deposit</option>
          <option value="withdrawal">📤 Withdrawal</option>
          <option value="trade">🔄 Trade</option>
          <option value="transfer">→ Transfer</option>
        </select>
        <select id="transaction-status-filter" className="search-dropdown" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="pending">⏳ Pending</option>
          <option value="completed">✅ Completed</option>
          <option value="failed">❌ Failed</option>
        </select>
      </div>
      <div className="aax-admin-table-container">
        <table className="aax-admin-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Lead</th>
              <th>Type</th>
              <th>Amount</th>
              <th>Fee Applied</th>
              <th>Currency</th>
              <th>Status</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="transactions-tbody">
            {paginatedTransactions.length === 0 ? (
              <tr><td colSpan="9" style={{ textAlign: 'center', padding: '32px', color: '#a3adc0' }}>No transactions found.</td></tr>
            ) : (
              paginatedTransactions.map(transaction => {
                const lead = leads.find(item => item.id === transaction.userId);
                const feeRate = getEffectiveFee(transaction);
                const feeAmount = (parseFloat(transaction.amount) * feeRate / 100).toFixed(2);
                const netAmount = (parseFloat(transaction.amount) - parseFloat(feeAmount)).toFixed(2);
                return (
                  <tr key={transaction.id}>
                    <td><code style={{ fontSize: '0.8rem' }}>{transaction.id.substring(0, 8)}...</code></td>
                    <td><strong>{lead ? formatLeadName(lead) : 'N/A'}</strong></td>
                    <td>{
                      transaction.type === 'deposit' ? '📥 Deposit' :
                      transaction.type === 'withdrawal' ? '📤 Withdrawal' :
                      transaction.type === 'trade' ? '🔄 Trade' :
                      '→ Transfer'
                    }</td>
                    <td>
                      <div>${parseFloat(transaction.amount).toFixed(2)}</div>
                      {feeRate > 0 && (
                        <div style={{ fontSize: '0.75rem', color: '#f3ba2f' }}>
                          Net: ${netAmount} (fee: {feeRate}%)
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: '0.85rem', color: '#a3adc0' }}>
                      {feeRate > 0 ? `-$${feeAmount} (${feeRate}%)` : '—'}
                    </td>
                    <td>{transaction.currency}</td>
                    <td><span className={`aax-status-badge status-${transaction.status.toLowerCase()}`}>
                      {transaction.status === 'completed' ? '✅' : transaction.status === 'pending' ? '⏳' : '❌'} {transaction.status}
                    </span></td>
                    <td style={{ fontSize: '0.85rem' }}>{new Date(transaction.date).toLocaleString()}</td>
                    <td>
                      {transaction.status === 'pending' ? (
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button
                            className="aax-btn-small btn-success"
                            onClick={() => handleApprove(transaction.id)}
                            title="Approve transaction"
                          >
                            ✅ Approve
                          </button>
                          <button
                            className="aax-btn-small btn-danger"
                            onClick={() => handleReject(transaction.id)}
                            title="Reject transaction"
                          >
                            ❌ Reject
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: '#A8AEB8', fontSize: '0.8rem' }}>
                          {transaction.status === 'completed' ? 'Completed' : 'Rejected'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="aax-pagination">
        <div style={{ color: '#a3adc0', fontSize: '0.85rem' }}>
          Showing {filteredTransactions.length > 0 ? startIndex + 1 : 0} to {Math.min(startIndex + rowsPerPage, filteredTransactions.length)} of {filteredTransactions.length} results
        </div>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <button
            className="aax-btn-small"
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage === 1}
            style={{ background: currentPage === 1 ? '#444A55' : '#363B44', opacity: currentPage === 1 ? 0.5 : 1 }}
          >
            ← Prev
          </button>
          {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map((i) => (
            <button
              key={i}
              className="aax-btn-small"
              onClick={() => handlePageChange(i)}
              style={{ 
                background: i === currentPage ? '#f3ba2f' : '#444A55',
                color: i === currentPage ? '#363B44' : '#848E9C',
                fontWeight: i === currentPage ? '700' : '600'
              }}
            >
              {i}
            </button>
          ))}
          <button
            className="aax-btn-small"
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage >= totalPages}
            style={{ background: currentPage >= totalPages ? '#444A55' : '#363B44', opacity: currentPage >= totalPages ? 0.5 : 1 }}
          >
            Next →
          </button>
        </div>
      </div>
    </div>
  );
};

export default Transactions;
