import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/frontend/components/layout/AppShell";
import { Badge } from "@/frontend/components/ui/Badge";
import { Card } from "@/frontend/components/ui/Card";
import { ROUTES } from "@/shared/constants/app";
import styles from "./page.module.css";

export default function NotFound() {
  return (
    <AppShell badgeText="404 Not Found" containerWidth="narrow">
      <Card as="section" padding="lg" variant="tonal">
        <div className={styles.hero}>
          <div className={styles.eyebrowRow}>
            <Badge tone="tertiary">Route Unavailable</Badge>
          </div>
          <h1 className={styles.title}>Page not found</h1>
          <p className={styles.lead}>
            The page you requested does not exist or has moved.
          </p>
          <div className={styles.actions}>
            <Link className={styles.actionLink} href={ROUTES.HOME}>
              <ArrowLeft aria-hidden="true" size={18} />
              <span>Return Home</span>
            </Link>
          </div>
        </div>
      </Card>
    </AppShell>
  );
}
