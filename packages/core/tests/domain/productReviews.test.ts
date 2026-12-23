import { describe, expect, it } from 'vitest';
import {
  buildProductReviewSummary,
  computeTotalSoldCount,
  DomainError,
  parseReviewImagesJson,
  roundRatingAverage,
  sanitizeReviewImagesInput,
} from '../../src/index.ts';

describe('Product Reviews & Sold Count domain rules', () => {
  it('computes total sold count safely from offset and real order quantities', () => {
    expect(computeTotalSoldCount(120, 15)).toBe(135);
    expect(computeTotalSoldCount(0, 0)).toBe(0);
    expect(computeTotalSoldCount(-5, 10)).toBe(10);
    expect(computeTotalSoldCount(10.9, 2.7)).toBe(12);
  });

  it('rounds rating averages to 1 decimal place and handles empty counts', () => {
    expect(roundRatingAverage(0, 0)).toBe(0);
    expect(roundRatingAverage(14, 3)).toBe(4.7);
    expect(roundRatingAverage(24, 5)).toBe(4.8);
    expect(roundRatingAverage(25, 5)).toBe(5);
  });

  it('parses and sanitizes review image URLs safely', () => {
    expect(parseReviewImagesJson('["/uploads/reviews/a.jpg", "/images/home/guide-step-1.webp"]')).toEqual([
      '/uploads/reviews/a.jpg',
      '/images/home/guide-step-1.webp',
    ]);
    expect(parseReviewImagesJson('not-json')).toEqual([]);

    expect(
      sanitizeReviewImagesInput([
        '/uploads/reviews/abc.webp',
        'https://cdn.example.com/photo.jpg',
      ]),
    ).toEqual(['/uploads/reviews/abc.webp', 'https://cdn.example.com/photo.jpg']);

    expect(() => sanitizeReviewImagesInput(['javascript:alert(1)'])).toThrow(DomainError);
    expect(() => sanitizeReviewImagesInput(['/uploads/../secret.png'])).toThrow(DomainError);
    expect(() =>
      sanitizeReviewImagesInput(['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg', '/e.jpg', '/f.jpg']),
    ).toThrow(DomainError);
  });

  it('builds accurate Shopee-style review summary counts', () => {
    const summary = buildProductReviewSummary([
      { rating: 5, comment: 'Rất tốt', imagesJson: '["/uploads/reviews/1.jpg"]' },
      { rating: 5, comment: '  ', imagesJson: '[]' },
      { rating: 4, comment: 'Khá ổn', imagesJson: '["/uploads/reviews/2.jpg"]' },
      { rating: 2, comment: 'Giao hơi lâu', imagesJson: '[]' },
    ]);

    expect(summary.totalCount).toBe(4);
    expect(summary.averageRating).toBe(4);
    expect(summary.ratingCounts).toEqual({ 1: 0, 2: 1, 3: 0, 4: 1, 5: 2 });
    expect(summary.withCommentCount).toBe(3);
    expect(summary.withImagesCount).toBe(2);
  });
});
