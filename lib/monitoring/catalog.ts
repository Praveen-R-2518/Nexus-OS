import type { NativeWorkflowKey } from "./types";

export type WorkflowCatalogEntry = {
  key: NativeWorkflowKey;
  label: string;
  cadenceSeconds: number;
  missedAfterSeconds: number;
  backlogAfterSeconds: number;
  leaseSeconds: number;
  scheduled: boolean;
};

function envConfigured(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function nativeInboundEnabled(): boolean {
  return process.env.NATIVE_META_INTAKE === "true"
    || process.env.NATIVE_GMAIL_INTAKE === "true"
    || process.env.NATIVE_IMAP_INTAKE === "true";
}

export const WORKFLOW_CATALOG: Record<NativeWorkflowKey, WorkflowCatalogEntry> = {
  followups: {
    key: "followups",
    label: "Follow-ups",
    cadenceSeconds: 15 * 60,
    missedAfterSeconds: 30 * 60,
    backlogAfterSeconds: 45 * 60,
    leaseSeconds: 10 * 60,
    scheduled: true,
  },
  "people-matching": {
    key: "people-matching",
    label: "People matching",
    cadenceSeconds: 15 * 60,
    missedAfterSeconds: 30 * 60,
    backlogAfterSeconds: 45 * 60,
    leaseSeconds: 6 * 60,
    scheduled: true,
  },
  "daily-report": {
    key: "daily-report",
    label: "Daily reports",
    cadenceSeconds: 15 * 60,
    missedAfterSeconds: 30 * 60,
    backlogAfterSeconds: 6 * 60 * 60,
    leaseSeconds: 3 * 60,
    scheduled: true,
  },
  "native-gmail": {
    key: "native-gmail",
    label: "Gmail synchronization",
    cadenceSeconds: 10 * 60,
    missedAfterSeconds: 20 * 60,
    backlogAfterSeconds: 30 * 60,
    leaseSeconds: 2 * 60,
    scheduled: true,
  },
  "gmail-import": {
    key: "gmail-import",
    label: "Gmail historical import",
    cadenceSeconds: 2 * 60,
    missedAfterSeconds: 6 * 60,
    backlogAfterSeconds: 30 * 60,
    leaseSeconds: 2 * 60,
    scheduled: true,
  },
  "native-mailbox": {
    key: "native-mailbox",
    label: "Generic IMAP synchronization",
    cadenceSeconds: 10 * 60,
    missedAfterSeconds: 20 * 60,
    backlogAfterSeconds: 30 * 60,
    leaseSeconds: 2 * 60,
    scheduled: true,
  },
  "native-inbound": {
    key: "native-inbound",
    label: "Inbound replay and processing",
    cadenceSeconds: 10 * 60,
    missedAfterSeconds: 20 * 60,
    backlogAfterSeconds: 30 * 60,
    leaseSeconds: 2 * 60,
    scheduled: true,
  },
  "native-outbound": {
    key: "native-outbound",
    label: "Outbound delivery",
    cadenceSeconds: 60,
    missedAfterSeconds: 3 * 60,
    backlogAfterSeconds: 10 * 60,
    leaseSeconds: 2 * 60,
    scheduled: true,
  },
  "social-publication": {
    key: "social-publication",
    label: "Social publication",
    cadenceSeconds: 60,
    missedAfterSeconds: 3 * 60,
    backlogAfterSeconds: 10 * 60,
    leaseSeconds: 2 * 60,
    scheduled: true,
  },
  creative: {
    key: "creative",
    label: "Creative generation",
    cadenceSeconds: 15 * 60,
    missedAfterSeconds: 24 * 60 * 60,
    backlogAfterSeconds: 30 * 60,
    leaseSeconds: 24 * 60 * 60,
    scheduled: false,
  },
  "native-monitoring": {
    key: "native-monitoring",
    label: "Workflow monitoring",
    cadenceSeconds: 10 * 60,
    missedAfterSeconds: 25 * 60,
    backlogAfterSeconds: 25 * 60,
    leaseSeconds: 60,
    scheduled: true,
  },
};

export function workflowEnabled(key: NativeWorkflowKey): boolean {
  switch (key) {
    case "followups":
      return envConfigured("FOLLOWUP_SCHEDULER_TOKEN");
    case "people-matching":
      return envConfigured("PEOPLE_MATCH_SCHEDULER_TOKEN");
    case "daily-report":
      return envConfigured("DAILY_REPORT_SCHEDULER_TOKEN");
    case "native-gmail":
    case "gmail-import":
      return process.env.NATIVE_GMAIL_INTAKE === "true"
        && envConfigured(key === "gmail-import" ? "GMAIL_IMPORT_SCHEDULER_TOKEN" : "NATIVE_GMAIL_SCHEDULER_TOKEN");
    case "native-mailbox":
      return process.env.NATIVE_IMAP_INTAKE === "true" && envConfigured("NATIVE_MAILBOX_SCHEDULER_TOKEN");
    case "native-inbound":
      return nativeInboundEnabled() && envConfigured("NATIVE_INBOUND_SCHEDULER_TOKEN");
    case "native-outbound":
      return process.env.NATIVE_OUTBOUND_QUEUE === "true"
        && process.env.NATIVE_OUTBOUND_DELIVERY === "true"
        && envConfigured("NATIVE_OUTBOUND_SCHEDULER_TOKEN");
    case "social-publication":
      return process.env.NATIVE_SOCIAL_PUBLICATION_QUEUE === "true"
        && process.env.NEXT_PUBLIC_FEATURE_SOCIAL_PUBLISHING === "true"
        && envConfigured("SOCIAL_PUBLICATION_SCHEDULER_TOKEN");
    case "creative":
      return process.env.NEXT_PUBLIC_FEATURE_SOCIAL_PUBLISHING === "true";
    case "native-monitoring":
      return envConfigured("NATIVE_MONITORING_SCHEDULER_TOKEN");
  }
}

export const ALERT_COOLDOWN_MS = 30 * 60 * 1000;
export const ALERT_HOURLY_LIMIT = 20;
export const REPEATED_FAILURE_THRESHOLD = 3;
export const RUN_RETENTION_DAYS = 14;
export const ALERT_RETENTION_DAYS = 30;
