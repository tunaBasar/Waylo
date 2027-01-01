import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// hog 01.01: the budget typed in 'Nereye gidebilirim?' was gone in the cart. The idea opens /plan/hotel/{id}, whose room
// choice rebuilt the plan from scratch (city, party, hotel, days) and dropped plan.budget. Every place that builds the
// plan anew on the way to the cart keeps it.
test('the hotel step of a plan keeps the budget of the trip ideas', async () => {
  const page = await readFile(new URL('../src/app/(customer)/plan/hotel/[id]/page.tsx', import.meta.url), 'utf8');
  const call = page.slice(page.indexOf('setPlan({ city: plan?.city'), page.indexOf('hotelStayApi.createQuote', page.indexOf('setPlan({ city: plan?.city')));
  assert.match(call, /\.\.\.\(plan\?\.budget \? \{ budget: plan\.budget \} : \{\}\)/);
  const quote = await readFile(new URL('../src/app/(customer)/quotes/[id]/page.tsx', import.meta.url), 'utf8');
  assert.match(quote, /setPlan\(\{ \.\.\.plan, adults: quote!\.adults/); // the quote step spreads the plan (budget kept)
  const ideas = await readFile(new URL('../src/lib/trip-ideas.ts', import.meta.url), 'utf8');
  assert.match(ideas, /\.\.\.\(p\.budget \? \{ budget: p\.budget \} : \{\}\)/);
});
