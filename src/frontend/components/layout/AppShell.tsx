import type { ReactNode } from "react";
import Link from "next/link";
import { Wind } from "lucide-react";
import { APP_NAME, CHALLENGE_TAG, ROUTES } from "@/shared/constants/app";
import { cn } from "@/shared/utils/cn";
import { Badge } from "@/frontend/components/ui/Badge";
import { PageContainer, type PageContainerWidth } from "./PageContainer";
import styles from "./AppShell.module.css";

export interface AppShellProps {
  badgeText?: string;
  containerWidth?: PageContainerWidth;
  aside?: ReactNode;
  footerText?: string;
  secondaryFooterText?: string;
  children: ReactNode;
}

/**
 * Shared responsive application shell providing semantic landmarks and desktop split support.
 */
export function AppShell({
  badgeText,
  containerWidth = "default",
  aside,
  footerText = `${APP_NAME} · ${CHALLENGE_TAG}`,
  secondaryFooterText = "Urban Air Quality Guidance",
  children,
}: AppShellProps) {
  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#main-content">
        Skip to main content
      </a>

      <header className={styles.header}>
        <PageContainer width={containerWidth}>
          <div className={styles.headerInner}>
            <nav aria-label="Primary navigation">
              <Link className={styles.brandLink} href={ROUTES.HOME}>
                <span aria-hidden="true" className={styles.brandIcon}>
                  <Wind size={18} />
                </span>
                <span>{APP_NAME}</span>
              </Link>
            </nav>
            {badgeText && (
              <Badge showDot tone="primary">
                {badgeText}
              </Badge>
            )}
          </div>
        </PageContainer>
      </header>

      <main className={styles.main} id="main-content" tabIndex={-1}>
        <PageContainer width={containerWidth}>
          <div className={cn(styles.grid, Boolean(aside) && styles.gridWithAside)}>
            <div className={styles.primaryColumn}>{children}</div>
            {aside && <aside className={styles.asideColumn}>{aside}</aside>}
          </div>
        </PageContainer>
      </main>

      <footer className={styles.footer}>
        <PageContainer width={containerWidth}>
          <div className={styles.footerInner}>
            <span>{footerText}</span>
            <span>{secondaryFooterText}</span>
          </div>
        </PageContainer>
      </footer>
    </div>
  );
}
