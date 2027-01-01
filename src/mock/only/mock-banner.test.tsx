import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { MockBanner } from '@/mock/only/mock-banner';

test('帯に、試しの画面であることを出す', () => {
  render(<MockBanner />);
  expect(screen.getByText('これは試しの画面です（本番の結果ではありません）')).toBeVisible();
});
