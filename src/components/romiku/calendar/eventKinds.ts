/** What each calendar event is, and the colour family it is drawn in. */
export const eventKinds: Record<string, { label: string; tone: string }> = {
  inquiry_follow_up: { label: "跟进询盘", tone: "blue" },
  outbound_follow_up: { label: "跟进开发", tone: "blue" },
  quote_follow_up: { label: "跟进报价", tone: "blue" },
  pi_follow_up: { label: "跟进 PI", tone: "blue" },
  quote_due: { label: "报价到期", tone: "purple" },
  pi_due: { label: "PI 到期", tone: "purple" },
  order_delivery: { label: "订单交期", tone: "amber" },
  production_due: { label: "工厂交期", tone: "green" },
  packing: { label: "装箱", tone: "teal" },
  manual_task: { label: "任务", tone: "neutral" },
};

/** Fill, border and text colours per tone; readable on white. */
export const toneColors: Record<
  string,
  { background: string; border: string; text: string }
> = {
  blue: { background: "#e6efff", border: "#9db7f5", text: "#1a3fa3" },
  purple: { background: "#efeaff", border: "#c0b2f2", text: "#4a32b0" },
  amber: { background: "#fff3dc", border: "#f0c878", text: "#6e3f00" },
  green: { background: "#e3f5e6", border: "#9fd4a9", text: "#17602a" },
  teal: { background: "#dff6f3", border: "#8fd3c9", text: "#0b5e55" },
  neutral: { background: "#eef1f5", border: "#c3cad6", text: "#384355" },
};

export const eventKind = (type: unknown) =>
  eventKinds[String(type)] ?? { label: "日程", tone: "neutral" };
