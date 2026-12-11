const confirmationKey = 'my-universe:safety-confirmed';

export const usageNoticeLines = [
  '歩きながら使わないでください。',
  '周りに人や物がないことを確認してください。',
  '気分が悪くなったら、すぐにゴーグルを外してください。',
];

export function wasUsageNoticeConfirmed() {
  try {
    return localStorage.getItem(confirmationKey) === 'yes';
  } catch {
    return false;
  }
}

export function rememberUsageNoticeConfirmation() {
  try {
    localStorage.setItem(confirmationKey, 'yes');
  } catch {
    // 保存できない場合も、現在のセッションでは確認済みとして進める。
  }
}

export function UsageNotice() {
  return <ul className="usage-notice">
    {usageNoticeLines.map((line) => <li key={line}>{line}</li>)}
  </ul>;
}
import type { ReactNode } from 'react';
import { PcDialog } from './PcDialog';


export function UsageHelp({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return <PcDialog title="操作説明" onClose={onClose}>
    {children}
    <h3>利用上の注意</h3>
    <UsageNotice />
    <button type="button" onClick={onClose}>閉じる</button>
  </PcDialog>;
}
