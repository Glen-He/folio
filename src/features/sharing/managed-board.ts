import type { DisplayMode } from "@/features/reports/display-mode";

export type ManagedBoard = {
  id: string;
  token: string;
  title: string;
  hasPassword: boolean;
  passcode: string | null;
  disabled: boolean;
  viewCount: number;
  itemCount: number;
  expiresAt: string | null;
  items: {
    slug: string;
    sharedAt: string;
    title: string;
    displayMode: DisplayMode;
  }[];
};
