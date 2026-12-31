import { platformDateTime } from "@/shared/platform-time";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IconChevronLeft, IconClock } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/page-header";
import { isGuestEmail } from "@/features/auth/guest/guest-identity";
import { listRecentSecurityActivity } from "@/features/account/security-activity";
import { requireSession } from "@/features/session/session";

export default async function SecurityLogPage() {
  const session = await requireSession();
  if (isGuestEmail(session.user.email)) redirect("/account");

  const events = await listRecentSecurityActivity(session.user.id, 50);

  return (
    <main className="min-h-svh bg-[var(--page-bg)] text-[var(--text-primary)] antialiased">
      <div className="account-shell">
        <PageHeader
          title="安全记录"
          actions={
            <Link href="/account" className="btn-light">
              <IconChevronLeft className="h-[15px] w-[15px]" />
              返回
            </Link>
          }
        />

        <div className="settings-stack">
          <section>
            <h2 className="settings-group-title tabular-nums">
              {events.length > 0
                ? `近期操作 · 共 ${events.length} 条`
                : "近期操作"}
            </h2>

            {events.length === 0 ? (
              <div className="settings-card px-6 py-12 text-center">
                <IconClock
                  strokeWidth={1.5}
                  className="mx-auto h-10 w-10 text-[var(--icon-muted)]"
                />
                <p className="mt-3 type-subtitle text-[var(--text-primary)]">
                  暂无安全操作记录
                </p>
                <p className="mt-1 type-caption text-[var(--text-secondary)]">
                  修改密码、更换邮箱、管理邀请码或变更资料后，相关记录将显示于此
                </p>
              </div>
            ) : (
              <div className="settings-card">
                {events.map((event) => (
                  <article key={event.id} className="settings-row">
                    <div className="settings-row-lead">
                      <span
                        className="security-event-dot"
                        data-tone={event.tone}
                        aria-hidden="true"
                      />
                      <div className="settings-row-copy">
                        <h3 className="settings-row-title truncate">
                          {event.label}
                        </h3>
                        <p className="settings-row-desc tabular-nums">
                          <span>
                            {platformDateTime(event.createdAt)}
                            {event.ip && event.ip !== "unknown"
                              ? ` · ${event.ip}`
                              : ""}
                          </span>
                        </p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
