import { notFound } from "next/navigation";
import { getLaundryRunStatus } from "@/lib/actions";
import { LaundryTimerClient } from "@/components/guest/laundry-timer-client";

export const dynamic = "force-dynamic";

/** Where QuickPay returns a QR guest after paying for a fixed-price wash. */
export default async function LaundryActivePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const status = await getLaundryRunStatus(token);
  if (!status) notFound();

  return <LaundryTimerClient accessToken={token} initial={status} />;
}
