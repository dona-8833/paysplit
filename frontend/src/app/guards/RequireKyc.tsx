import type { ReactNode } from "react";

type RequireKycProps = {
  children: ReactNode;
};

export function RequireKyc({ children }: RequireKycProps) {
  return <>{children}</>;
}
