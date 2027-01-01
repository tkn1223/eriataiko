import { ErrorBlock } from '@/mock/ui/components/error-block';

/** 試し用の大会がデータベースに無いときの案内。 */
export function MockMissing() {
  return (
    <div className="px-4 py-8">
      <ErrorBlock
        heading="試し用の大会がまだ入っていません"
        message="運営の方に確認してください。"
      />
    </div>
  );
}
