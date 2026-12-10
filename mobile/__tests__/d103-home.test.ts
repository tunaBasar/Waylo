import { cartBadge, homeGreeting, pickFeatured, pickHero } from '@/features/plan/home';

const c = (value: string, total: number | null, cover: string | null = `u/${value}`) => ({ value, title: value, cover, credit: null, price: '1 TL', total });

describe('D103 home picks', () => {
  test('featured is the city with the most bookable hotels', () => {
    expect(pickFeatured([c('A', 3), c('B', 9), c('C', 9)])?.value).toBe('B');
    expect(pickFeatured([c('A', null), c('B', 0)])).toBeNull();
    expect(pickFeatured([])).toBeNull();
  });
  test('hero avoids the featured photo when it can', () => {
    expect(pickHero([c('A', 1), c('B', 2)], 'A')?.value).toBe('B');
    expect(pickHero([c('A', 1), c('B', 2, null)], 'A')?.value).toBe('A');
    expect(pickHero([c('A', 1, null)], null)).toBeNull();
  });
  test('greeting', () => {
    expect(homeGreeting(null)).toBe('Seyahatinizi planlayın');
    expect(homeGreeting({ firstName: 'Deniz' })).toBe('Merhaba, Deniz');
    expect(homeGreeting({ fullName: 'Ayşe Yılmaz' })).toBe('Merhaba, Ayşe');
    expect(homeGreeting({})).toBe('Merhaba');
  });
  test('cart badge', () => {
    expect(cartBadge(0)).toBeNull();
    expect(cartBadge(3)).toBe('3');
    expect(cartBadge(120)).toBe('99+');
  });
});
