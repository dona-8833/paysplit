import type { ReactNode } from "react";

type RequireAdminProps = {
  children: ReactNode;
};

export function RequireAdmin({ children }: RequireAdminProps) {
  return <>{children}</>;
}
