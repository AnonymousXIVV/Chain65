/* ============================================================================
 * src/admin-app/data/mockData.js — Admin data layer (backend-only).
 * ----------------------------------------------------------------------------
 * Every function here delegates to the real PHP backend through ../adminApi.
 * There is no mock seed data, no DEMO_* constants, and no lead-impersonation
 * demo fallback. Functions whose backend equivalent does not exist yet
 * resolve to empty arrays / no-op success so callers do not crash.
 *
 * The legacy file name is kept ("mockData.js") only so the import paths
 * scattered across the admin panels do not need to be rewritten.
 * ==========================================================================*/

import {
  listOffices       as apiListOffices,
  listTeams         as apiListTeams,
  listStaff         as apiListStaff,
  listLeads         as apiListLeads,
  createLeadApi,
  updateLeadApi     as apiUpdateLead,
  assignLeadApi,
  deleteLeadApi     as apiDeleteLead,
  restoreLeadApi    as apiRestoreLead,
  importLeadsApi,
  bulkAssignLeadsApi,
  listAllTransactions       as apiListAllTransactions,
  updateTransactionStatusApi as apiUpdateTransactionStatus,
  getAdminToken,
} from '../adminApi';
import { ROLE, makeLoginLink } from '../shared';

const ok = (value) => Promise.resolve(value);

// ---------------------------------------------------------------------------
// Client-portal display data (no admin backend) — these returned mock
// crypto prices / cards / transactions / branding before. The user-facing
// wallet uses src/api.js (real backend) for cards, transactions, and
// notifications; the admin app does not need any of these, so we hand back
// empty / null shapes here. Wire a real source later (e.g. a prices feed
// for crypto, a settings table for branding) and remove the placeholders.
// ---------------------------------------------------------------------------
export const getCryptoData       = ()        => ok([]);

/**
 * getTransactionData — silo-scoped global ledger from the backend. Replaces
 * the legacy localStorage cache `chainiq_transactions_global`. Returns the
 * transactions array directly (admin UI shape) so callers don't have to
 * unwrap a `{success, data}` envelope.
 *
 * Resolves to [] when the admin is not signed in or the call fails so the
 * UI can render an empty table instead of crashing.
 */
export const getTransactionData = async () => {
  if (!getAdminToken()) return [];
  try {
    const { transactions } = await apiListAllTransactions({ limit: 500 });
    return Array.isArray(transactions) ? transactions : [];
  } catch (err) {
    console.warn('[Admin] getTransactionData failed:', err?.message || err);
    return [];
  }
};

export const getCardData         = ()        => ok([]);
export const getNotifications    = ()        => ok([]);
export const getUserSettings     = (userId)  => {
  if (!userId) return Promise.reject(new Error('User ID is required for user settings.'));
  // Minimal real defaults — NOT mock data, just the app's bootstrap config.
  return ok({
    userId,
    name: '',
    email: '',
    currency: 'USD',
    timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
    showCardBalance: true,
    onlineStatus: true,
    priceAlertEnabled: false,
    priceAlertAsset: null,
    priceAlertLastPrice: 0,
  });
};

// ---------------------------------------------------------------------------
// Leads (admin-side, backend only)
// ---------------------------------------------------------------------------

let _lastDeletedBin = [];

/**
 * getLeads()
 *   Backend-only. Returns the live leads page (silo-scoped per role) plus
 *   pre-fetches the deleted-leads bin for SuperAdminPanel's bin tab.
 *   When no admin token is present we resolve to an empty array (the panels
 *   render their empty state) — there is no mock fallback.
 */
export const getLeads = async () => {
  if (!getAdminToken()) return [];
  try {
    const live    = await apiListLeads({ limit: 500 });
    const deleted = await apiListLeads({ limit: 500, includeDeleted: 'only' }).catch(() => ({ leads: [] }));
    _lastDeletedBin = deleted.leads || [];
    return live.leads;
  } catch (error) {
    console.error('[adminData] getLeads failed', error);
    return [];
  }
};

/** Deleted-leads bin captured by the most recent getLeads() call. */
export const getDeletedLeadsBin = () => _lastDeletedBin;

export const getSimulatedUsers = () => getLeads();
export const getUsers          = () => getLeads();

export const getLead = async (leadId) => {
  if (!leadId) return Promise.reject(new Error('leadId is required.'));
  const leads = await getLeads();
  return leads.find((l) => l && l.id === leadId) || null;
};

export const getLeadByEmail = async (email) => {
  if (!email) return Promise.reject(new Error('email is required.'));
  const leads = await getLeads();
  return leads.find((l) => (l.email || '').toLowerCase() === email.toLowerCase()) || null;
};

export const searchLeads = async (query) => {
  const q = (query || '').toLowerCase();
  const leads = await getLeads();
  return leads.filter((l) =>
    (l.name || '').toLowerCase().includes(q) ||
    (l.email || '').toLowerCase().includes(q),
  );
};

// ---------------------------------------------------------------------------
// Office / Team / Staff fetchers — back the SuperAdminPanel CRM. Backend only.
// ---------------------------------------------------------------------------

const ROLE_LABEL_TO_CONST = {
  'Super Admin':    ROLE.SUPER_ADMIN,
  'Office Manager': ROLE.OFFICE_MANAGER,
  'Team Leader':    ROLE.TEAM_LEADER,
  'Agent':          ROLE.AGENT,
};

function staffToUser(s) {
  const roleConst = ROLE_LABEL_TO_CONST[s.role] || s.role;
  return {
    id:          s.id,
    name:        s.name,
    email:       s.email,
    role:        roleConst,
    officeId:    s.officeId,
    teamId:      s.teamId,
    status:      s.status,
    lastLoginAt: s.lastLoginAt,
    // Real admin passwords stay on the server; UI shows masked placeholder.
    password:    '••••••••',
    loginLink:   makeLoginLink(s.id, roleConst),
    // Online/offline is a per-browser concept — remote listing always reports false.
    isLoggedIn:  false,
  };
}

export const getStaffUsers = async () => {
  if (!getAdminToken()) return [];
  try {
    const rows = await apiListStaff();
    return rows.map(staffToUser);
  } catch (error) {
    console.error('[adminData] getStaffUsers failed', error);
    return [];
  }
};

export const getOffices = async () => {
  if (!getAdminToken()) return [];
  try {
    const rows = await apiListOffices();
    return rows.map((o) => ({
      id:          o.id,
      name:        o.name,
      managerId:   o.managerId,
      managerName: o.managerName,
      teamCount:   o.teamCount,
      agentCount:  o.agentCount,
      leadCount:   o.leadCount,
    }));
  } catch (error) {
    console.error('[adminData] getOffices failed', error);
    return [];
  }
};

export const getTeams = async () => {
  if (!getAdminToken()) return [];
  try {
    const rows = await apiListTeams();
    return rows.map((t) => ({
      id:         t.id,
      name:       t.name,
      officeId:   t.officeId,
      leaderId:   t.leaderId,
      leaderName: t.leaderName,
      maxSize:    t.maxSize,
      agentCount: t.agentCount,
      leadCount:  t.leadCount,
    }));
  } catch (error) {
    console.error('[adminData] getTeams failed', error);
    return [];
  }
};

// ---------------------------------------------------------------------------
// Auth — admin auth lives in ../adminApi (adminLogin/adminLogout). The
// client-portal auth lives in src/api.js. There is no in-app shadow login
// here anymore.
// ---------------------------------------------------------------------------

export const authLogin = () =>
  Promise.reject(new Error('Use src/api.js authLogin (real client backend).'));

export const authRegister = (name, email, password) => ok({
  id: `local-${Date.now()}`,
  name,
  email,
  password,
  status: 'active',
  kycStatus: 'Not Submitted',
  lastLogin: new Date().toISOString(),
  balances: {},
  registeredDate: new Date().toISOString().split('T')[0],
});

export const changeAccountPassword = (_userId, _currentPassword, _newPassword) =>
  ok({ success: true });

// ---------------------------------------------------------------------------
// Mutations — most are no-op echoes (UI uses optimistic local state); the
// lead/staff CRM mutations route through the real backend.
// ---------------------------------------------------------------------------

export const updateStaffUser   = (_userId, updates) => ok({ ...updates });

/**
 * updateTransaction — backend-first when an admin token is present, otherwise
 * a harmless local echo so unit tests / unauthenticated previews don't crash.
 *
 * Today the only mutation surfaced from the admin UI is the status change
 * (approve / reject / reverse). Other fields in `updates` are ignored on the
 * server side. Returns the canonical row in admin UI shape.
 */
export const updateTransaction = async (txnId, updates) => {
  if (!getAdminToken()) return { id: txnId, ...updates };
  if (!updates || updates.status === undefined) {
    return { id: txnId, ...updates };
  }
  try {
    const row = await apiUpdateTransactionStatus(txnId, updates.status);
    return row || { id: txnId, ...updates };
  } catch (err) {
    console.error('[Admin] updateTransaction failed:', err?.message || err);
    throw err;
  }
};

/**
 * updateLead — backend-first when an admin token is present, otherwise a
 * harmless local echo. Recognised assignment fields:
 *   assignedToOffice / assignedToTeam / assignedToAgent
 * routed through /assign (which enforces hierarchy). Other fields go
 * through PATCH /leads/{id}. Returns the canonical server row.
 */
export const updateLead = async (leadId, updates) => {
  if (!getAdminToken()) return { id: leadId, ...updates };

  const hasAssignment =
    updates.assignedToOffice !== undefined
    || updates.assignedToTeam !== undefined
    || updates.assignedToAgent !== undefined;

  try {
    let lead = null;
    if (hasAssignment) {
      lead = await assignLeadApi(leadId, {
        officeId: updates.assignedToOffice,
        teamId:   updates.assignedToTeam,
        agentId:  updates.assignedToAgent,
      });
    }
    const fieldUpdate = await apiUpdateLead(leadId, updates);
    if (fieldUpdate) lead = fieldUpdate;
    return lead || { id: leadId, ...updates };
  } catch (error) {
    console.error('[adminData] updateLead failed', error);
    throw error;
  }
};

export const deleteLead = async (leadId, opts = {}) => {
  if (!getAdminToken()) return { success: true };
  return apiDeleteLead(leadId, opts);
};

export const restoreLead = async (leadId) => {
  if (!getAdminToken()) return { success: true };
  return apiRestoreLead(leadId);
};

export const createLead = async (data) => {
  if (!getAdminToken()) return { id: `local-${Date.now()}`, ...data };
  return createLeadApi(data);
};

export const bulkImportLeads = async (leads) => {
  if (!getAdminToken()) return { success: true, created: Array.isArray(leads) ? leads.length : 0 };
  return importLeadsApi(Array.isArray(leads) ? leads : []);
};

/**
 * bulkAssignLeads(leadIds, agentId, officeId, teamId)
 * Legacy positional signature kept for the SuperAdminPanel UI. Pass `null`
 * to clear a level (send to unassigned pool); pass `undefined` to keep current.
 */
export const bulkAssignLeads = async (leadIds, agentId, officeId, teamId) => {
  if (!getAdminToken()) return { success: true };
  return bulkAssignLeadsApi(Array.isArray(leadIds) ? leadIds : [], {
    agentId, officeId, teamId,
  });
};
// NOTE: createOfficeApi / createTeamApi / createStaffUser are exported by
// adminApi.js (createOffice, createTeam, createAgentApi) and called directly
// by App.jsx — they are not re-exported here.
