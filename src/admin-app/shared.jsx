import React from 'react';
import { useConfirmDialog } from './components/ConfirmModal/ConfirmModal';

export const ROLE = {
  SUPER_ADMIN: 'Super Admin',
  OFFICE_MANAGER: 'Office Manager',
  TEAM_LEADER: 'Team Leader',
  AGENT: 'Agent',
};

export const LEAD_STATUSES = ['New','In Line','No Answer','Deposit','Failed Deposit','Didn\'t Register','Not Interested','Low Potential','NA1','NA2','NA3','Never Answer','No Potential','Wrong Person','Wrong Number','Call Back'];

// Distinct color per lead stage so every pill in the status workflow timeline
// has its own identity instead of falling back to a generic gray. Also covers
// the 'Trades ON'/'Trades OFF' sentinel entries the backend writes to status
// history when the Trades Feature toggle is flipped.
export const STAGE_COLOR_MAP = {
  'New':              '#8ab89a',
  'In Line':          '#7a9bc4',
  'No Answer':        '#c9a86a',
  'Deposit':          '#7fb89a',
  'Failed Deposit':   '#d98a8a',
  "Didn't Register":  '#a89cc4',
  'Not Interested':   '#c89aa0',
  'Low Potential':    '#c9b56a',
  'NA1':              '#7eb5c0',
  'NA2':              '#6ea0ad',
  'NA3':              '#5e8a9a',
  'Never Answer':     '#c98a8a',
  'No Potential':     '#b07070',
  'Wrong Person':     '#c489a8',
  'Wrong Number':     '#b888c4',
  'Call Back':        '#7eb59a',
  'Trades ON':        '#7fb89a',
  'Trades OFF':       '#c9a86a',
};

// Stable fallback palette for any unknown / future stage so we never grey-out.
// We hash the stage name to pick a palette slot deterministically.
const STAGE_FALLBACK_PALETTE = [
  '#a89cc4', '#7eb5b0', '#c9a085', '#7a9bc4', '#c9b56a',
  '#a0b88a', '#c98a8a', '#7eb5c0', '#b89cc4', '#d98a8a',
];

export const stageColor = (stage) => {
  if (!stage) return STAGE_FALLBACK_PALETTE[0];
  if (STAGE_COLOR_MAP[stage]) return STAGE_COLOR_MAP[stage];
  let hash = 0;
  for (let i = 0; i < stage.length; i += 1) {
    hash = (hash * 31 + stage.charCodeAt(i)) >>> 0;
  }
  return STAGE_FALLBACK_PALETTE[hash % STAGE_FALLBACK_PALETTE.length];
};

export const normalizeStage = (stage) => {
  if (!stage || typeof stage !== 'string') return 'Unknown';
  const normalized = stage.trim();
  if (normalized.toLowerCase() === 'contacted') {
    // 'Contacted' is intentionally removed as a visible status in Agent Portfolio.
    return 'In Line';
  }
  return normalized;
};

export const NotificationContext = React.createContext(null);
export const DataContext = React.createContext(null);

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 30, color: '#fff', background: '#2A2E36', minHeight: '100vh' }}>
          <h1>Something went wrong</h1>
          <p>{this.state.error?.message || 'Unexpected error.'}</p>
          <p>Check console for details.</p>
        </div>
      );
    }

    return this.props.children;
  }
}

export const makeLoginLink = (userId, role) => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (!role || role === ROLE.SUPER_ADMIN) return `${origin}/admin/super-admin/${userId}`;
  if (role === ROLE.OFFICE_MANAGER) return `${origin}/admin/office-manager/${userId}`;
  if (role === ROLE.TEAM_LEADER) return `${origin}/admin/team-leader/${userId}`;
  if (role === ROLE.AGENT) return `${origin}/admin/agent/${userId}`;
  return `${origin}/admin/staff-login`;
};

/**
 * initialData
 *
 * Empty bootstrap state. The admin app is now backend-driven: offices, teams,
 * staff (admins/agents) and leads come from the SQLite database via the admin
 * API on every mount. We intentionally do NOT seed any mock offices, teams,
 * agents, or leads here — those would otherwise drown out the real records
 * the user creates and persists through the CRM panels.
 */
export const initialData = {
  users:            [],
  offices:          [],
  teams:            [],
  leads:            [],
  deletedLeads:     [],
  sysNotifications: [],
};

export const getOfficeName = (officeId, offices) => offices.find((o) => o.id === officeId)?.name || '-';
export const getTeamName = (teamId, teams) => teams.find((t) => t.id === teamId)?.name || '-';
export const getUserName = (userId, users) => users.find((u) => u.id === userId)?.name || '-';

export const normalizeLeadAssignment = (lead, users, teams) => {
  if (!lead) return lead;
  const normalized = { ...lead };
  const agent = normalized.assignedToAgent ? users.find((u) => u.id === normalized.assignedToAgent) : null;
  const team = normalized.assignedToTeam ? teams.find((t) => t.id === normalized.assignedToTeam) : null;

  if (agent) {
    normalized.assignedToTeam = agent.teamId || null;
    normalized.assignedToOffice = agent.officeId || null;
  } else if (team) {
    normalized.assignedToOffice = team.officeId || null;
  }

  if (normalized.assignedToTeam) {
    const teamFromLead = teams.find((t) => t.id === normalized.assignedToTeam);
    if (teamFromLead) {
      normalized.assignedToOffice = teamFromLead.officeId || normalized.assignedToOffice;
    }
  }

  return normalized;
};

export const getCountryFlag = (code, countryName) => {
  if (!code || typeof code !== 'string') {
    return <span className="aax-flag-fallback" title={countryName || 'Unknown'}>🏳️</span>;
  }
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) {
    return <span className="aax-flag-fallback" title={countryName || code}>{code}</span>;
  }
  const emoji = normalized
    .split('')
    .map((char) => String.fromCodePoint(0x1f1e6 + char.charCodeAt(0) - 65))
    .join('');
  const url = `https://flagcdn.com/24x18/${normalized.toLowerCase()}.png`;
  return (
    <span className="aax-country-flag-wrapper" title={countryName || normalized}>
      <span className="aax-flag-emoji" aria-label={`Flag of ${countryName || normalized}`} role="img">{emoji}</span>
      <img
        className="aax-flag-image"
        src={url}
        alt={countryName || normalized}
        onError={(e) => { e.currentTarget.style.display = 'none'; }}
      />
    </span>
  );
};
export const getTeamAgentCount = (teamId, users) => users.filter((u) => u.role === ROLE.AGENT && u.teamId === teamId).length;
export const countByRole = (users, role) => users.filter((u) => u.role === role).length;
export const countOnlineByRole = (users, role) => users.filter((u) => u.role === role && u.isLoggedIn).length;

export const formatLeadId = (id) => {
  if (!id || typeof id !== 'string') return '#00000';
  const match = id.match(/(\d+)/);
  const num = match ? Number(match[1]) : NaN;
  if (Number.isNaN(num)) return '#00000';
  return `#${String(num).padStart(5, '0')}`;
};

export const statusClass = (stage) => {
  const key = stage
    ?.toLowerCase()
    ?.replace(/[^a-z0-9]+/g, '-')
    ?.replace(/^-+|-+$/g, '') || 'unknown';
  return `aax-status-${key}`;
};


// --- Edit Lead modal: lets super admin / staff edit core lead fields. ---
function leadPasswordStrength(pw) {
  if (!pw) return { level: 0, label: 'Empty' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  const labels = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong', 'Excellent'];
  return { level: score, label: labels[score] };
}

function generateLeadPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const pool = upper + lower + digits + symbols;
  const pick = (s) => s[Math.floor(Math.random() * s.length)];
  let pwd = pick(upper) + pick(lower) + pick(digits) + pick(symbols);
  for (let i = 0; i < 10; i += 1) pwd += pick(pool);
  return pwd.split('').sort(() => Math.random() - 0.5).join('');
}

export function EditLeadModal({ lead, onClose, onSave }) {
  const [firstName, setFirstName] = React.useState(lead?.firstName || '');
  const [lastName, setLastName] = React.useState(lead?.lastName || '');
  const [email, setEmail] = React.useState(lead?.email || '');
  const [phone, setPhone] = React.useState(lead?.phone || '');
  const [country, setCountry] = React.useState(lead?.country || '');
  const [countryCode, setCountryCode] = React.useState(lead?.countryCode || '');
  const [clientPassword, setClientPassword] = React.useState(lead?.clientPassword || '');
  const [showPwd, setShowPwd] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  if (!lead) return null;

  const pwStrength = leadPasswordStrength(clientPassword);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedEmail = email.trim();
    if (!trimmedFirst || !trimmedLast || !trimmedEmail) {
      setFormError('First name, last name and email are required.');
      return;
    }
    setFormError('');
    onSave({
      firstName: trimmedFirst,
      lastName: trimmedLast,
      name: `${trimmedFirst} ${trimmedLast}`,
      email: trimmedEmail,
      phone: phone.trim(),
      country: country.trim(),
      countryCode: countryCode.trim().toUpperCase(),
      clientPassword: clientPassword,
    });
  };

  const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 9999, overflowY: 'auto', padding: '24px 16px', WebkitOverflowScrolling: 'touch' };
  const card = { background: '#363B44', border: '1px solid #444A55', borderRadius: 12, padding: 24, width: '100%', maxWidth: 520, maxHeight: 'calc(100vh - 48px)', overflowY: 'auto', color: '#EAECEF', boxShadow: '0 24px 64px rgba(0,0,0,0.6)', boxSizing: 'border-box', margin: 'auto' };
  const labelStyle = { display: 'block', fontSize: 12, color: '#848E9C', marginBottom: 6, marginTop: 12 };
  const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #444A55', background: '#363B44', color: '#EAECEF', fontSize: 14, boxSizing: 'border-box' };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={card} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Edit Lead Profile</h2>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#848E9C', fontSize: 22, cursor: 'pointer' }}>×</button>
        </div>
        <p style={{ margin: '0 0 8px 0', color: '#848E9C', fontSize: 13 }}>Changes here propagate everywhere this lead is shown.</p>
        {formError && (
          <div style={{ background: 'rgba(255,69,58,0.12)', border: '1px solid rgba(255,69,58,0.45)', color: '#FF6B61', padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 8 }}>
            {formError}
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>First Name</label>
              <input style={inputStyle} value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
            </div>
            <div>
              <label style={labelStyle}>Last Name</label>
              <input style={inputStyle} value={lastName} onChange={(e) => setLastName(e.target.value)} required />
            </div>
          </div>
          <label style={labelStyle}>Email</label>
          <input type="email" style={inputStyle} value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label style={labelStyle}>Phone</label>
          <input style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 1234567" />
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>Country</label>
              <input style={inputStyle} value={country} onChange={(e) => setCountry(e.target.value)} />
            </div>
            <div>
              <label style={labelStyle}>Code</label>
              <input style={inputStyle} value={countryCode} onChange={(e) => setCountryCode(e.target.value)} placeholder="US" maxLength={3} />
            </div>
          </div>
          <div className="aax-pw-field" style={{ marginTop: 16 }}>
            <div className="aax-pw-field-head">
              <label className="aax-pw-field-label" htmlFor="aax-lead-pw-input">
                Account password
              </label>
              <button
                type="button"
                className="aax-pw-generate"
                onClick={() => { setClientPassword(generateLeadPassword()); setShowPwd(true); }}
                title="Generate a strong password"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
                Generate
              </button>
            </div>
            <div className="aax-pw-input-wrap">
              <input
                id="aax-lead-pw-input"
                className="aax-pw-input"
                type={showPwd ? 'text' : 'password'}
                value={clientPassword}
                onChange={(e) => setClientPassword(e.target.value)}
                placeholder="Set / change account password"
                autoComplete="new-password"
              />
              <button
                type="button"
                className="aax-pw-toggle"
                onClick={() => setShowPwd(s => !s)}
                title={showPwd ? 'Hide password' : 'Show password'}
                aria-label={showPwd ? 'Hide password' : 'Show password'}
              >
                {showPwd ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a19.77 19.77 0 0 1 4.22-5.22" />
                    <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 7 11 7a19.86 19.86 0 0 1-3.17 4.19" />
                    <path d="M14.12 14.12A3 3 0 1 1 9.88 9.88" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
            <div className="aax-pw-meta">
              <div className="aax-pw-strength" data-level={pwStrength.level}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    className={'aax-pw-bar' + (i < pwStrength.level ? ' is-on' : '')}
                  />
                ))}
              </div>
              <span className="aax-pw-hint">
                {clientPassword
                  ? `${pwStrength.label} · ${clientPassword.length} chars`
                  : 'Use 12+ chars with letters, numbers, and a symbol'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 22 }}>
            <button type="button" onClick={onClose} style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #444A55', background: 'transparent', color: '#EAECEF', cursor: 'pointer' }}>Cancel</button>
            <button type="submit" style={{ padding: '10px 22px', borderRadius: 8, border: 'none', background: '#F0B90B', color: '#2A2E36', fontWeight: 700, cursor: 'pointer' }}>Save Changes</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- Create Lead modal: spawn a new lead with optional team/agent target. ---
//
// Used by OfficeManagerPanel + TeamLeaderPanel. The backend auto-defaults the
// office/team to the caller's scope when those fields are omitted, so the
// modal only surfaces selectors for the levels the actor can choose. The
// SuperAdminPanel has its own (much richer) lead-import flow and does not
// use this modal.
export function CreateLeadModal({ scope, teamsForOffice = [], agents = [], onClose, onCreate }) {
  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [country, setCountry] = React.useState('');
  const [countryCode, setCountryCode] = React.useState('');
  const [stage, setStage] = React.useState('New');
  const [funnel, setFunnel] = React.useState('');
  const [teamId, setTeamId] = React.useState(scope?.teamId || '');
  const [agentId, setAgentId] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  const filteredAgents = teamId
    ? agents.filter(a => a.teamId === teamId)
    : agents;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const f = firstName.trim();
    const l = lastName.trim();
    const em = email.trim();
    if (!f || !l || !em) {
      setFormError('First name, last name and email are required.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await onCreate({
        firstName:   f,
        lastName:    l,
        name:        `${f} ${l}`,
        email:       em,
        phone:       phone.trim(),
        country:     country.trim(),
        countryCode: countryCode.trim().toUpperCase(),
        stage,
        funnel:      funnel.trim() || null,
        // Auto-default office to scope.officeId; omit team/agent unless picked.
        assignedToOffice: scope?.officeId || null,
        assignedToTeam:   teamId || scope?.teamId || null,
        assignedToAgent:  agentId || scope?.agentId || null,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 9999, overflowY: 'auto', padding: '24px 16px' };
  const card = { background: '#363B44', border: '1px solid #444A55', borderRadius: 12, padding: 24, width: '100%', maxWidth: 520, maxHeight: 'calc(100vh - 48px)', overflowY: 'auto', color: '#EAECEF', boxShadow: '0 24px 64px rgba(0,0,0,0.6)', boxSizing: 'border-box', margin: 'auto' };
  const labelStyle = { display: 'block', fontSize: 12, color: '#848E9C', marginBottom: 6, marginTop: 12 };
  const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #444A55', background: '#363B44', color: '#EAECEF', fontSize: 14, boxSizing: 'border-box' };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={card} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>New Lead</h2>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#848E9C', fontSize: 22, cursor: 'pointer' }}>×</button>
        </div>
        <p style={{ margin: '0 0 8px 0', color: '#848E9C', fontSize: 13 }}>
          {scope?.teamId
            ? 'Lead will be created inside your team.'
            : scope?.officeId
              ? 'Lead will be created inside your office. Pick a team and agent if you already know who should work it.'
              : 'Lead will be created in the unassigned pool.'}
        </p>
        {formError && (
          <div style={{ background: 'rgba(255,69,58,0.12)', border: '1px solid rgba(255,69,58,0.45)', color: '#FF6B61', padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 8 }}>
            {formError}
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>First Name *</label>
              <input style={inputStyle} value={firstName} onChange={(e) => setFirstName(e.target.value)} required autoFocus />
            </div>
            <div>
              <label style={labelStyle}>Last Name *</label>
              <input style={inputStyle} value={lastName} onChange={(e) => setLastName(e.target.value)} required />
            </div>
          </div>
          <label style={labelStyle}>Email *</label>
          <input type="email" style={inputStyle} value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label style={labelStyle}>Phone</label>
          <input style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 1234567" />
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>Country</label>
              <input style={inputStyle} value={country} onChange={(e) => setCountry(e.target.value)} />
            </div>
            <div>
              <label style={labelStyle}>Code</label>
              <input style={inputStyle} value={countryCode} onChange={(e) => setCountryCode(e.target.value)} placeholder="US" maxLength={3} />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>Stage</label>
              <select style={inputStyle} value={stage} onChange={(e) => setStage(e.target.value)}>
                {LEAD_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Funnel</label>
              <input style={inputStyle} value={funnel} onChange={(e) => setFunnel(e.target.value)} placeholder="organic, paid, etc." />
            </div>
          </div>
          {teamsForOffice.length > 0 && !scope?.teamId && (
            <>
              <label style={labelStyle}>Team (optional)</label>
              <select style={inputStyle} value={teamId} onChange={(e) => { setTeamId(e.target.value); setAgentId(''); }}>
                <option value="">— Unassigned —</option>
                {teamsForOffice.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </>
          )}
          {filteredAgents.length > 0 && (
            <>
              <label style={labelStyle}>Agent (optional)</label>
              <select style={inputStyle} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                <option value="">— Unassigned —</option>
                {filteredAgents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 22 }}>
            <button type="button" onClick={onClose} style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #444A55', background: 'transparent', color: '#EAECEF', cursor: 'pointer' }}>Cancel</button>
            <button type="submit" disabled={submitting} style={{ padding: '10px 22px', borderRadius: 8, border: 'none', background: '#F0B90B', color: '#2A2E36', fontWeight: 700, cursor: submitting ? 'wait' : 'pointer', opacity: submitting ? 0.7 : 1 }}>
              {submitting ? 'Creating…' : 'Create Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- Add Comment modal: append a single comment to a lead's thread. ---
//
// Used by OfficeManagerPanel + TeamLeaderPanel + (already in) AgentPanel.
// On submit, calls onSubmit(text) which is expected to call updateLead with
// `{ comment: text }`. The backend appends a row to lead_comments and bumps
// last_comment_date — the optimistic+canonical refresh in App.updateLead
// keeps the UI in sync.
export function AddCommentModal({ leadName, onClose, onSubmit }) {
  const [text, setText] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setSubmitting(true);
    try {
      await onSubmit(t);
    } finally {
      setSubmitting(false);
    }
  };

  const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 };
  const card = { background: '#363B44', border: '1px solid #444A55', borderRadius: 12, padding: 24, width: '100%', maxWidth: 480, color: '#EAECEF', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={card} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Add Comment</h2>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#848E9C', fontSize: 22, cursor: 'pointer' }}>×</button>
        </div>
        {leadName && (
          <p style={{ margin: '0 0 12px 0', color: '#848E9C', fontSize: 13 }}>
            Lead: <span style={{ color: '#EAECEF' }}>{leadName}</span>
          </p>
        )}
        <form onSubmit={handleSubmit}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            autoFocus
            placeholder="Type your note…"
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #444A55', background: '#363B44', color: '#EAECEF', fontSize: 14, resize: 'vertical', boxSizing: 'border-box' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
            <button type="button" onClick={onClose} style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #444A55', background: 'transparent', color: '#EAECEF', cursor: 'pointer' }}>Cancel</button>
            <button type="submit" disabled={submitting || !text.trim()} style={{ padding: '8px 18px', borderRadius: 8, border: 'none', background: '#F0B90B', color: '#2A2E36', fontWeight: 700, cursor: (submitting || !text.trim()) ? 'not-allowed' : 'pointer', opacity: (submitting || !text.trim()) ? 0.5 : 1 }}>
              {submitting ? 'Saving…' : 'Save Comment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- KYC Review modal: review documents the lead has uploaded, approve/reject. ---
export function KycReviewModal({ lead, onClose, onUpdate, showNotification }) {
  const [status, setStatus] = React.useState(lead?.kycStatus || 'Not Submitted');
  const [notes, setNotes] = React.useState(lead?.kycNotes || '');
  const [confirmDialog, confirm] = useConfirmDialog();

  const documents = React.useMemo(() => {
    const fromLead = Array.isArray(lead?.kycDocuments) ? lead.kycDocuments : [];
    try {
      const raw = lead?.id ? localStorage.getItem(`chainiq_kyc_${lead.id}`) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.kycDocuments)) {
          const merged = [...fromLead];
          parsed.kycDocuments.forEach(d => { if (!merged.find(x => x.id === d.id)) merged.push(d); });
          return merged;
        }
      }
    } catch (_) {}
    return fromLead;
  }, [lead?.id, lead?.kycDocuments]);

  React.useEffect(() => {
    try {
      const raw = lead?.id ? localStorage.getItem(`chainiq_kyc_${lead.id}`) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.kycStatus && parsed.kycStatus !== lead.kycStatus) {
          setStatus(parsed.kycStatus);
        }
      }
    } catch (_) {}
  }, [lead?.id]);

  if (!lead) return null;

  const handleSave = () => {
    onUpdate({ kycStatus: status, kycNotes: notes });
    showNotification(`KYC status for ${lead.firstName} ${lead.lastName} set to ${status}.`);
    onClose();
  };

  const handleDownload = (doc) => {
    try {
      const a = document.createElement('a');
      a.href = doc.dataUrl;
      a.download = doc.name || `kyc-document-${Date.now()}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error('Failed to download document:', err);
      showNotification('Could not download document.');
    }
  };

  const handleRemoveDoc = async (docId) => {
    const ok = await confirm({
      title: 'Remove document?',
      message: 'Remove this document from the lead? This cannot be undone.',
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    const next = documents.filter(d => d.id !== docId);
    onUpdate({ kycDocuments: next });
  };

  const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 };
  const card = { background: '#363B44', border: '1px solid #444A55', borderRadius: 12, padding: 28, width: '100%', maxWidth: 720, maxHeight: '90vh', overflowY: 'auto', color: '#EAECEF' };
  const docRow = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', background: '#363B44', border: '1px solid #444A55', borderRadius: 8, marginBottom: 8 };

  return (
    <>
    <div style={overlay} onClick={onClose}>
      <div style={card} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>KYC Review · {lead.firstName} {lead.lastName}</h2>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#848E9C', fontSize: 22, cursor: 'pointer' }}>×</button>
        </div>

        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, color: '#848E9C', marginBottom: 6 }}>Submitted documents ({documents.length})</div>
          {documents.length === 0 ? (
            <div style={{ padding: 18, background: '#2A2E36', border: '1px dashed #444A55', borderRadius: 8, color: '#848E9C', textAlign: 'center', fontSize: 13 }}>
              No documents uploaded by this lead yet.
            </div>
          ) : (
            documents.map(doc => {
              const isImage = (doc.type || '').startsWith('image/');
              return (
                <div key={doc.id} style={docRow}>
                  <div style={{ width: 56, height: 56, borderRadius: 6, background: '#2A2E36', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                    {isImage
                      ? <img src={doc.dataUrl} alt={doc.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <span style={{ fontSize: 22 }}>📄</span>}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{doc.name}</div>
                    <div style={{ fontSize: 12, color: '#848E9C' }}>{doc.docType || 'Document'} · {doc.type || 'unknown'} · uploaded {doc.uploadedAt ? new Date(doc.uploadedAt).toLocaleDateString() : ''}</div>
                  </div>
                  <button type="button" onClick={() => handleDownload(doc)} style={{ padding: '6px 12px', borderRadius: 6, background: '#F0B90B', color: '#2A2E36', border: 'none', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Download</button>
                  <button type="button" onClick={() => handleRemoveDoc(doc.id)} style={{ padding: '6px 10px', borderRadius: 6, background: 'transparent', color: '#f6465d', border: '1px solid #f6465d', cursor: 'pointer', fontSize: 12 }}>Remove</button>
                </div>
              );
            })
          )}
        </div>

        <div style={{ marginTop: 16 }}>
          <label style={{ display: 'block', fontSize: 12, color: '#848E9C', marginBottom: 6 }}>KYC Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #444A55', background: '#363B44', color: '#EAECEF' }}>
            <option value="Not Submitted">Not Submitted</option>
            <option value="Under Review">Under Review</option>
            <option value="Pending">Pending Review</option>
            <option value="Verified">Verified</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        <div style={{ marginTop: 12 }}>
          <label style={{ display: 'block', fontSize: 12, color: '#848E9C', marginBottom: 6 }}>Admin notes</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #444A55', background: '#363B44', color: '#EAECEF', resize: 'vertical' }} placeholder="Notes about KYC decision (optional)" />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button type="button" onClick={onClose} style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #444A55', background: 'transparent', color: '#EAECEF', cursor: 'pointer' }}>Close</button>
          <button type="button" onClick={handleSave} style={{ padding: '10px 22px', borderRadius: 8, border: 'none', background: '#F0B90B', color: '#2A2E36', fontWeight: 700, cursor: 'pointer' }}>Save Decision</button>
        </div>
      </div>
    </div>
    {confirmDialog}
    </>
  );
}

/**
 * Bulk Trades on/off action group, shared by every panel that has a leads
 * table with row selection (Super Admin, Office Manager, Team Leader).
 *
 * Props:
 *   selectedIds       string[]                — currently selected lead ids
 *   updateLead        (id, updates) => void   — same updateLead the panel passes
 *                                                to per-row edits; handles
 *                                                optimistic UI + backend sync
 *                                                + audit-trail entry server-side
 *   showNotification  (msg) => void           — toast/notification helper
 *   onDone            () => void              — clear selection callback (optional)
 *   actorName         string                  — current admin's display name
 *   actorId           string                  — current admin's id
 *
 * Disabling Trades is a destructive-ish action (cuts the client off from the
 * Trades section) so we always confirm. Enabling is silent — it just turns
 * access back on.
 */
/**
 * Compact pill that shows whether a lead currently has Trades access.
 * Defaults to "ON" when the field is missing (legacy rows) so admins
 * don't see "OFF" for clients we never explicitly disabled.
 */
export function TradesStatusBadge({ enabled }) {
  const on = enabled !== false;
  const style = on
    ? { background: 'rgba(14,203,129,0.12)', color: '#0ECB81', border: '1px solid #0ECB8140' }
    : { background: 'rgba(245,158,11,0.12)', color: '#F59E0B', border: '1px solid #F59E0B40' };
  return (
    <span
      title={on ? 'Trades section is visible to this client' : 'Trades section is hidden from this client'}
      style={{ ...style, padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}
    >
      {on ? 'ON' : 'OFF'}
    </span>
  );
}

export function BulkTradesActions({ selectedIds, updateLead, showNotification, onDone, actorName, actorId }) {
  const count = selectedIds.length;
  const disabled = count === 0;
  const [confirmDialog, confirm] = useConfirmDialog();

  const apply = async (tradesEnabled) => {
    if (disabled) {
      showNotification('Select at least one lead first.');
      return;
    }
    if (!tradesEnabled) {
      const ok = await confirm({
        title: 'Disable Trades?',
        message:
          `Switch Trades OFF for ${count} client${count === 1 ? '' : 's'}? `
          + 'They will lose access to the Trades section in their dashboard until you turn it back on.',
        confirmLabel: 'Switch OFF',
        tone: 'warning',
      });
      if (!ok) return;
    }
    selectedIds.forEach((id) => {
      try {
        updateLead(id, { tradesEnabled, _actorName: actorName, _actorId: actorId });
      } catch (_) { /* per-row failure is surfaced by updateLead */ }
    });
    showNotification(
      tradesEnabled
        ? `Trades enabled for ${count} client${count === 1 ? '' : 's'}.`
        : `Trades disabled for ${count} client${count === 1 ? '' : 's'}.`
    );
    if (onDone) onDone();
  };

  const onStyle = {
    padding: '6px 10px',
    background: disabled ? 'rgba(14, 203, 129, 0.12)' : 'rgba(14, 203, 129, 0.18)',
    color: disabled ? '#5b8a76' : '#0ECB81',
    border: '1px solid rgba(14, 203, 129, 0.45)',
    borderRadius: 4,
    fontSize: 12,
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
  };
  const offStyle = {
    ...onStyle,
    background: disabled ? 'rgba(240, 185, 11, 0.10)' : 'rgba(240, 185, 11, 0.16)',
    color: disabled ? '#8a7a3a' : '#F0B90B',
    border: '1px solid rgba(240, 185, 11, 0.4)',
  };

  return (
    <>
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ fontSize: 11, color: '#848E9C', marginRight: 2 }}>Trades Feature:</span>
      <button
        type="button"
        onClick={() => apply(true)}
        disabled={disabled}
        style={onStyle}
        title="Switch Trades ON for the selected clients"
      >
        <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', background: disabled ? '#5b8a76' : '#0ECB81' }} />
        ON
      </button>
      <button
        type="button"
        onClick={() => apply(false)}
        disabled={disabled}
        style={offStyle}
        title="Switch Trades OFF for the selected clients"
      >
        <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', background: disabled ? '#8a7a3a' : '#F0B90B' }} />
        OFF
      </button>
    </div>
    {confirmDialog}
    </>
  );
}

/**
 * Compact pill that shows whether a lead currently has Cards access.
 * Mirrors TradesStatusBadge with a distinct violet accent so the two
 * feature flags don't visually collide in the same row.
 */
export function CardsStatusBadge({ enabled }) {
  const on = enabled !== false;
  const style = on
    ? { background: 'rgba(155,109,255,0.14)', color: '#9B6DFF', border: '1px solid #9B6DFF40' }
    : { background: 'rgba(245,158,11,0.12)', color: '#F59E0B', border: '1px solid #F59E0B40' };
  return (
    <span
      title={on ? 'Cards section is visible to this client' : 'Cards section is hidden from this client'}
      style={{ ...style, padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}
    >
      {on ? 'ON' : 'OFF'}
    </span>
  );
}

export function BulkCardsActions({ selectedIds, updateLead, showNotification, onDone, actorName, actorId }) {
  const count = selectedIds.length;
  const disabled = count === 0;
  const [confirmDialog, confirm] = useConfirmDialog();

  const apply = async (cardsEnabled) => {
    if (disabled) {
      showNotification('Select at least one lead first.');
      return;
    }
    if (!cardsEnabled) {
      const ok = await confirm({
        title: 'Disable Cards?',
        message:
          `Switch Cards OFF for ${count} client${count === 1 ? '' : 's'}? `
          + 'They will lose access to the Cards section in their dashboard until you turn it back on.',
        confirmLabel: 'Switch OFF',
        tone: 'warning',
      });
      if (!ok) return;
    }
    selectedIds.forEach((id) => {
      try {
        updateLead(id, { cardsEnabled, _actorName: actorName, _actorId: actorId });
      } catch (_) { /* per-row failure is surfaced by updateLead */ }
    });
    showNotification(
      cardsEnabled
        ? `Cards enabled for ${count} client${count === 1 ? '' : 's'}.`
        : `Cards disabled for ${count} client${count === 1 ? '' : 's'}.`
    );
    if (onDone) onDone();
  };

  const onStyle = {
    padding: '6px 10px',
    background: disabled ? 'rgba(155,109,255,0.10)' : 'rgba(155,109,255,0.18)',
    color: disabled ? '#6e5a99' : '#9B6DFF',
    border: '1px solid rgba(155,109,255,0.45)',
    borderRadius: 4,
    fontSize: 12,
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
  };
  const offStyle = {
    ...onStyle,
    background: disabled ? 'rgba(240, 185, 11, 0.10)' : 'rgba(240, 185, 11, 0.16)',
    color: disabled ? '#8a7a3a' : '#F0B90B',
    border: '1px solid rgba(240, 185, 11, 0.4)',
  };

  return (
    <>
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ fontSize: 11, color: '#848E9C', marginRight: 2 }}>Cards Feature:</span>
      <button
        type="button"
        onClick={() => apply(true)}
        disabled={disabled}
        style={onStyle}
        title="Switch Cards ON for the selected clients"
      >
        <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', background: disabled ? '#6e5a99' : '#9B6DFF' }} />
        ON
      </button>
      <button
        type="button"
        onClick={() => apply(false)}
        disabled={disabled}
        style={offStyle}
        title="Switch Cards OFF for the selected clients"
      >
        <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', background: disabled ? '#8a7a3a' : '#F0B90B' }} />
        OFF
      </button>
    </div>
    {confirmDialog}
    </>
  );
}
