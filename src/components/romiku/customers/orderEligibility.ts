// In the preview, a quotation, PI or an unconfirmed order cannot qualify a prospect.
export function canArchive(order: Record<string, unknown>) {
  return Boolean(
    order.id &&
      !order.voided_at &&
      [
        "confirmed",
        "in_production",
        "ready_to_ship",
        "shipped",
        "awaiting_payment",
        "completed",
      ].includes(String(order.status)),
  );
}
