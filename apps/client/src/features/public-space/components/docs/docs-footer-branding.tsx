import clsx from "clsx";
import styles from "./docs.module.css";
import { LT4_APP_NAME } from "@/lt4/branding/lt4-brand.tsx";
import { LT4_REPO_URL, LT4_VERSION } from "@/lt4/version.ts";

export default function DocsFooterBranding({
  className,
  refSource = "public-space",
}: {
  className?: string;
  refSource?: string;
}) {
  return (
    <footer className={clsx(styles.footer, className)}>
      <a
        className={styles.footerBranding}
        href={`https://docmost.com?ref=${refSource}`}
        target="_blank"
        rel="noreferrer"
      >
        Powered by Docmost v{APP_VERSION}
      </a>
      {/* LT4: eigener Fork-Name + Version unter dem Docmost-Hinweis */}
      <div>
        <a
          className={clsx(styles.footerBranding, styles.footerBrandingLt4)}
          href={LT4_REPO_URL}
          target="_blank"
          rel="noreferrer"
        >
          {LT4_APP_NAME} v{LT4_VERSION}
        </a>
      </div>
    </footer>
  );
}
