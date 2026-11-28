import React, { useEffect, useMemo, useState } from 'react';

import { useAuth } from './auth/AuthProvider';
import {
  adminRolesFromAccessToken,
  canAccessCrmView,
  canAccessView,
  crmRolesFromAccessToken,
} from './auth/roles';
import { Orchestration } from './pages/Orchestration';
import { Credentials } from './pages/Credentials';
import { ComplianceConfig } from './pages/ComplianceConfig';
import { CoverageMatrix } from './pages/CoverageMatrix';
import { AmlCases } from './pages/AmlCases';
import { RliMonitor } from './pages/RliMonitor';
import { DsarQueue } from './pages/DsarQueue';
import { ListingTakedown } from './pages/ListingTakedown';
import { IdentityReview } from './pages/IdentityReview';
import { VoModeration } from './pages/VoModeration';
import { AbuseControls } from './pages/AbuseControls';
import { PartnerDirectoryAdmin } from './pages/PartnerDirectoryAdmin';
import { WhatsAppChannel } from './pages/WhatsAppChannel';
import { AsteAdmin } from './pages/AsteAdmin';
import { CrmShell } from './pages/crm/CrmShell';
import { Analytics } from './pages/Analytics';
import { WhatsAppPresence } from './pages/WhatsAppPresence';
import { CallbacksShell } from './pages/callbacks/CallbacksShell';

type View =
  | 'credentials'
  | 'coverage'
  | 'dsar'
  | 'takedown'
  | 'identity'
  | 'vo'
  | 'abuse'
  | 'partners'
  | 'whatsapp'
  | 'aste'
  | 'orchestration'
  | 'compliance'
  | 'aml'
  | 'rli'
  | 'crm'
  | 'analytics'
  | 'callbacks';

const NAV: { key: View; label: string; hint: string }[] = [
  { key: 'analytics', label: 'Analytics', hint: 'Visits · sources · funnels' },
  { key: 'crm', label: 'CRM', hint: 'Contacts · pipelines' },
  { key: 'callbacks', label: 'Callbacks', hint: 'Inbox · routing · hours' },
  { key: 'credentials', label: 'Credentials', hint: 'Ops · expiring first' },
  { key: 'coverage', label: 'Coverage', hint: 'Ops / support read' },
  { key: 'dsar', label: 'DSAR', hint: 'DPO only' },
  { key: 'takedown', label: 'Takedown', hint: 'DSA reports' },
  { key: 'identity', label: 'Identity', hint: 'Manual verify' },
  { key: 'vo', label: 'Verified Owner', hint: 'VO moderation' },
  { key: 'abuse', label: 'Abuse', hint: 'Dup · suspend' },
  { key: 'partners', label: 'Partners', hint: 'Directory · T28' },
  { key: 'whatsapp', label: 'EC WhatsApp', hint: 'Inbox · API Hub' },
  { key: 'aste', label: 'Aste', hint: 'Analyses · waitlist' },
  { key: 'orchestration', label: 'Orchestration', hint: 'Assign tasks' },
  { key: 'compliance', label: 'Compliance', hint: 'Legal basis' },
  { key: 'aml', label: 'AML / KYC', hint: 'Risk cases' },
  { key: 'rli', label: 'RLI monitor', hint: 'Lease deadlines' },
];

const VIEWS: Record<View, React.ReactNode> = {
  analytics: <Analytics />,
  callbacks: <CallbacksShell />,
  crm: <CrmShell />,
  credentials: <Credentials />,
  coverage: <CoverageMatrix />,
  dsar: <DsarQueue />,
  takedown: <ListingTakedown />,
  identity: <IdentityReview />,
  vo: <VoModeration />,
  abuse: <AbuseControls />,
  partners: <PartnerDirectoryAdmin />,
  whatsapp: <WhatsAppChannel />,
  aste: <AsteAdmin />,
  orchestration: <Orchestration />,
  compliance: <ComplianceConfig />,
  aml: <AmlCases />,
  rli: <RliMonitor />,
};

function BrandMark({ className = 'brand__mark' }: { className?: string }) {
  return (
    <div className={className} aria-hidden>
      E<span>.</span>
    </div>
  );
}

function LoginGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isConfigured, signIn } = useAuth();

  if (isAuthenticated) {
    return <>{children}</>;
  }

  if (!isConfigured) {
    return (
      <div className="login login--plain">
        <div className="login__panel">
          <p className="login__eyebrow">EasyCasa · Back office</p>
          <div className="login__brand">
            <BrandMark className="login__mark" />
            <p className="login__wordmark">EasyCasa</p>
          </div>
          <h1 className="login__title">OIDC not configured</h1>
          <p className="login__copy">
            Set <code className="mono">VITE_OIDC_ISSUER</code> and{' '}
            <code className="mono">VITE_OIDC_CLIENT_ID</code>, then rebuild the admin image.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="login">
      <div className="login__panel">
        <p className="login__eyebrow">Back office</p>
        <div className="login__brand">
          <BrandMark className="login__mark" />
          <p className="login__wordmark">EasyCasa</p>
        </div>
        <h1 className="login__title">Sign in to continue</h1>
        <p className="login__copy">
          Operations, compliance, and support for the EasyCasa Italia platform.
        </p>
        <button type="button" className="btn btn--primary login__cta" onClick={() => void signIn()}>
          Sign in with admin account
        </button>
        <p className="login__foot">
          <a href="https://easycasaita.com" target="_blank" rel="noreferrer">
            easycasaita.com
          </a>
        </p>
      </div>
    </div>
  );
}

function BuildMarker() {
  const [sha, setSha] = useState<string>('…');
  useEffect(() => {
    const baked = import.meta.env.VITE_GIT_SHA as string | undefined;
    if (baked?.trim()) {
      setSha(baked.trim());
      return;
    }
    const base = import.meta.env.VITE_API_BASE_URL ?? 'https://easycasaita.com/api';
    void fetch(`${base.replace(/\/$/, '')}/version`)
      .then((r) => r.json())
      .then((j: { gitSha?: string }) => setSha(j.gitSha ?? 'unknown'))
      .catch(() => setSha('unknown'));
  }, []);
  return (
    <p className="muted mono" style={{ margin: '0.75rem 0 0' }}>
      build {sha}
    </p>
  );
}

export function App() {
  const { isAuthenticated, signOut, accessToken } = useAuth();
  const adminRoles = useMemo(() => adminRolesFromAccessToken(accessToken), [accessToken]);
  const crmRoles = useMemo(() => crmRolesFromAccessToken(accessToken), [accessToken]);
  const allowedNav = useMemo(
    () =>
      NAV.filter((n) =>
        n.key === 'crm' ? canAccessCrmView(adminRoles, crmRoles) : canAccessView(adminRoles, n.key),
      ),
    [adminRoles, crmRoles],
  );
  const initialView = ((): View => {
    if (typeof window !== 'undefined') {
      const h = window.location.hash.replace(/^#/, '');
      if (h === 'whatsapp' || h.startsWith('whatsapp/')) return 'whatsapp';
      if (h === 'aste' || h.startsWith('aste/')) return 'aste';
      if (h === 'crm' || h.startsWith('crm/')) return 'crm';
      if (h === 'callbacks' || h.startsWith('callbacks/')) return 'callbacks';
    }
    return 'credentials';
  })();
  const [view, setView] = useState<View>(initialView);
  const [alertCount, setAlertCount] = useState(0);
  const [navOpen, setNavOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('ec-admin-nav') !== 'hidden';
  });

  function toggleNav() {
    setNavOpen((open) => {
      const next = !open;
      window.localStorage.setItem('ec-admin-nav', next ? 'open' : 'hidden');
      return next;
    });
  }

  const activeView = allowedNav.some((n) => n.key === view)
    ? view
    : (allowedNav[0]?.key ?? null);

  function go(next: View) {
    setView(next);
    if (typeof window !== 'undefined') {
      if (next === 'whatsapp') {
        const cur = window.location.hash.replace(/^#/, '');
        if (!cur.startsWith('whatsapp')) window.location.hash = 'whatsapp';
      } else if (next === 'aste') {
        const cur = window.location.hash.replace(/^#/, '');
        if (!cur.startsWith('aste')) window.location.hash = 'aste';
      } else if (next === 'crm') {
        const cur = window.location.hash.replace(/^#/, '');
        if (!cur.startsWith('crm')) window.location.hash = 'crm';
      } else if (next === 'callbacks') {
        const cur = window.location.hash.replace(/^#/, '');
        if (!cur.startsWith('callbacks')) window.location.hash = 'callbacks';
      } else {
        window.location.hash = '';
      }
    }
  }

  return (
    <LoginGate>
      <div className={`shell${activeView === 'whatsapp' ? ' shell--wa' : ''}${navOpen ? '' : ' shell--nav-collapsed'}`}>
        <aside className="sidebar">
          <div className="brand">
            <button
              type="button"
              className="nav-toggle"
              aria-expanded={navOpen}
              aria-label={navOpen ? 'Hide menu' : 'Show menu'}
              onClick={toggleNav}
            >
              <span aria-hidden="true">{navOpen ? '‹' : '›'}</span>
            </button>
            {navOpen ? (
              <>
                <BrandMark />
                <div className="brand__text">
                  <span className="brand__name">EasyCasa</span>
                  <span className="brand__tag">Back office</span>
                </div>
              </>
            ) : null}
          </div>
          {navOpen && isAuthenticated ? (
            <button type="button" className="nav-item" onClick={() => void signOut()}>
              <span className="nav-item__label">Sign out</span>
              <span className="nav-item__hint">End session</span>
            </button>
          ) : null}
          {navOpen ? (
          <>
          <nav className="sidebar__nav" aria-label="Back office">
            {allowedNav.map((n) => (
              <button
                key={n.key}
                className={`nav-item${activeView === n.key ? ' nav-item--active' : ''}`}
                onClick={() => go(n.key)}
              >
                <span className="nav-item__label">{n.label}</span>
                <span className="nav-item__hint">
                  {n.key === 'whatsapp' && alertCount > 0 ? `${alertCount} new` : n.hint}
                </span>
              </button>
            ))}
          </nav>
          <div className="sidebar__foot">
            {isAuthenticated ? <WhatsAppPresence onCount={setAlertCount} /> : null}
            <BuildMarker />
          </div>
          </>
          ) : null}
        </aside>
        {!navOpen ? (
          <button type="button" className="nav-reveal" aria-label="Show menu" onClick={toggleNav}>
            <span aria-hidden="true">›</span>
          </button>
        ) : null}
        <main className="content">
          {activeView ? (
            VIEWS[activeView]
          ) : (
            <p>
              No admin role on this account. Ask an operator to assign an{' '}
              <code className="mono">admin_*</code> realm role in Keycloak. Bare{' '}
              <code className="mono">admin</code> is not enough.
            </p>
          )}
        </main>
      </div>
    </LoginGate>
  );
}
