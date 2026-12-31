import { Suspense } from "react";
import { ResetPasswordForm } from "@/features/auth/password-recovery";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
