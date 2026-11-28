import Link from "next/link";
import { Activity, ArrowRight, ShieldCheck } from "lucide-react";
import { AppShell } from "@/frontend/components/layout/AppShell";
import { Badge } from "@/frontend/components/ui/Badge";
import { Card } from "@/frontend/components/ui/Card";
import { APP_NAME, ROUTES } from "@/shared/constants/app";
import styles from "./page.module.css";

const FOUNDATION_CHECKS = [
  { label: "Application Shell & Tokens", status: "Active" },
  { label: "Responsive Grid (320px–1440px)", status: "Verified" },
  { label: "Error & Loading Boundaries", status: "Configured" },
  { label: "Health Endpoint Contract", status: "Ready" },
] as const;

export default function HomePage() {
  return (
    <AppShell
      aside={
        <Card as="section" padding="lg" variant="glass">
          <h2 className={styles.panelHeading}>System Readiness</h2>
          <ul className={styles.statusList}>
            {FOUNDATION_CHECKS.map((item) => (
              <li className={styles.statusItem} key={item.label}>
                <span>{item.label}</span>
                <span className={styles.statusValue}>{item.status}</span>
              </li>
            ))}
          </ul>
        </Card>
      }
      badgeText="Foundation Ready"
      secondaryFooterText="Foundation Architecture"
    >
      <Card as="section" padding="lg" variant="tonal">
        <div className={styles.hero}>
          <div className={styles.eyebrowRow}>
            <Badge
              icon={<ShieldCheck size={14} />}
              tone="secondary"
            >
              Shared Foundation (F)
            </Badge>
          </div>
          <h1 className={styles.title}>{APP_NAME}</h1>
          <p className={styles.lead}>
            Core responsive shell, Atmospheric Obsidian design tokens, and
            server health infrastructure are ready for feature phases.
          </p>
          <div className={styles.actions}>
            <Link className={styles.actionLink} href="/onboarding/welcome">
              <span>Start Guided Setup</span>
              <ArrowRight aria-hidden="true" size={18} />
            </Link>
            <Link className={styles.secondaryActionLink} href={ROUTES.HEALTH_API}>
              <Activity aria-hidden="true" size={18} />
              <span>Health Endpoint</span>
            </Link>
          </div>
        </div>
      </Card>
    </AppShell>
  );
}
