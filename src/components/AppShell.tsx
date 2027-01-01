import { useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
};

export function PageHeader({
  title,
  eyebrow,
  action,
  back,
}: {
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="dk-page-header">
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
        {back}
        <div style={{ minWidth: 0 }}>
          {eyebrow && <div className="dk-page-eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
        </div>
      </div>
      {action}
    </header>
  );
}

export function DesktopSidebar({
  shopName,
  shopTagline,
  shopLogo,
  userName,
  userRole,
  navItems,
  activeId,
  onSelect,
  onSignOut,
  signOutLabel,
  collapsed,
  onToggleCollapse,
}: {
  shopName: string;
  shopTagline: string;
  shopLogo?: string;
  userName: string;
  userRole: string;
  navItems: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onSignOut: () => void;
  signOutLabel: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const logoSrc = shopLogo || "/shop-logo.svg";
  return (
    <aside className={`dk-sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="dk-sidebar-head">
        <div className="dk-shop-avatar" aria-hidden="true">
          <img src={logoSrc} alt={shopName} />
        </div>
        <div className="dk-shop-meta">
          <strong>{shopName}</strong>
          <small>{shopTagline}</small>
        </div>
        <button
          type="button"
          className="dk-collapse-btn"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={onToggleCollapse}
        >
          {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
      </div>

      <nav className="dk-sidebar-nav" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeId === item.id;
          return (
            <button
              type="button"
              key={item.id}
              className={`dk-nav-item ${active ? "active" : ""}`}
              aria-current={active ? "page" : undefined}
              title={collapsed ? item.label : undefined}
              onClick={() => onSelect(item.id)}
            >
              <Icon size={19} style={{ flex: "none" }} />
              <span className="dk-nav-label">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="dk-sidebar-foot">
        <div className="dk-profile">
          <div className="dk-avatar">{(userName[0] || "U").toUpperCase()}</div>
          <div className="dk-profile-meta">
            <strong>{userName}</strong>
            <small>{userRole}</small>
          </div>
          <button
            type="button"
            className="dk-icon-btn"
            aria-label={signOutLabel}
            onClick={onSignOut}
          >
            <LogOut size={17} />
          </button>
        </div>
        <div className="dk-powered">
          <img src="/dukan-icon.png" alt="Dukan" />
          <span className="dk-powered-text">Powered by Dukan</span>
        </div>
      </div>
    </aside>
  );
}

export function MobileBottomNavigation({
  primaryItems,
  activeId,
  onSelect,
}: {
  primaryItems: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav
      className="dk-bottom-nav"
      style={{ ["--nav-cols" as string]: primaryItems.length }}
      aria-label="Mobile navigation"
    >
      {primaryItems.map((item) => {
        const Icon = item.icon;
        const active = activeId === item.id;
        return (
          <button
            type="button"
            key={item.id}
            className={`dk-bottom-item ${active ? "active" : ""}`}
            aria-current={active ? "page" : undefined}
            onClick={() => onSelect(item.id)}
          >
            <Icon size={20} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function AppShell({
  shopName,
  shopTagline,
  shopLogo,
  userName,
  userRole,
  offline,
  offlineLabel,
  navItems,
  mobilePrimaryItems,
  activeId,
  onSelect,
  onSignOut,
  moreLabel,
  signOutLabel,
  headerActions,
  children,
}: {
  shopName: string;
  shopTagline: string;
  shopLogo?: string;
  userName: string;
  userRole: string;
  offline: boolean;
  offlineLabel: string;
  navItems: NavItem[];
  mobilePrimaryItems: NavItem[];
  mobileMoreItems?: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onSignOut: () => void;
  moreLabel: string;
  signOutLabel: string;
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("dk-sidebar-collapsed") === "1",
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toggleCollapse = () => {
    setCollapsed((c) => {
      const next = !c;
      localStorage.setItem("dk-sidebar-collapsed", next ? "1" : "0");
      return next;
    });
  };
  const logoSrc = shopLogo || "/shop-logo.svg";

  return (
    <div className="dk-shell">
      <DesktopSidebar
        shopName={shopName}
        shopTagline={shopTagline}
        shopLogo={shopLogo}
        userName={userName}
        userRole={userRole}
        navItems={navItems}
        activeId={activeId}
        onSelect={onSelect}
        onSignOut={onSignOut}
        signOutLabel={signOutLabel}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapse}
      />

      <div className="dk-main">
        <header className="dk-header">
          <button
            type="button"
            className="dk-icon-btn mobile"
            aria-label={moreLabel}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            style={{ width: 38, height: 38, minHeight: 38 }}
          >
            <Menu size={21} />
          </button>
          <div className="dk-header-shop">
            <img src={logoSrc} alt={shopName} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="dk-header-title">{shopName}</div>
              <div className="dk-header-sub">
                <span className={`dk-sync-dot ${offline ? "offline" : ""}`} />
                <span>{offline ? offlineLabel : `${userName} · ${userRole}`}</span>
              </div>
            </div>
          </div>
          {headerActions && <div className="dk-header-actions">{headerActions}</div>}
        </header>

        <main className="dk-scroll">
          <div className="dk-content">{children}</div>
        </main>

        <MobileBottomNavigation
          primaryItems={mobilePrimaryItems}
          activeId={activeId}
          onSelect={onSelect}
        />
      </div>

      {drawerOpen && (
        <div
          className="drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={moreLabel}
            className="drawer"
          >
            <div className="row between drawer-head">
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <div className="dk-shop-avatar" aria-hidden="true">
                  <img src={logoSrc} alt={shopName} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: 14 }}>{shopName}</strong>
                  <small style={{ color: "var(--color-text-muted)" }}>{shopTagline}</small>
                </div>
              </div>
              <button
                type="button"
                className="dk-icon-btn"
                aria-label="Close"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="drawer-nav">
              {navItems
                .filter((item) => !["purchases", "suppliers", "expenses"].includes(item.id))
                .map((item) => {
                const Icon = item.icon;
                const active = activeId === item.id;
                return (
                  <button
                    type="button"
                    key={item.id}
                    className={active ? "selected" : ""}
                    onClick={() => {
                      setDrawerOpen(false);
                      onSelect(item.id);
                    }}
                  >
                    <Icon size={19} />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="dk-btn dk-btn-danger dk-btn-full"
              onClick={() => {
                setDrawerOpen(false);
                onSignOut();
              }}
            >
              <LogOut size={17} />
              {signOutLabel}
            </button>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                marginTop: "auto",
                paddingTop: 8,
                color: "var(--color-text-muted)",
                fontSize: 11.5,
              }}
            >
              <img src="/dukan-icon.png" alt="Dukan" style={{ width: 15, height: 15, borderRadius: 4 }} />
              <span>Powered by Dukan</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
