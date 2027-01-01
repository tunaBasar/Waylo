/**
 * Feedback s6 (item 6): "Otel yöneticisi" was chosen and the list showed "Otel personeli". The page sends the chosen role
 * (the hotel select does not reset it, test/team-grant.test.mjs) and the server stores it; the person already had the
 * staff role on that hotel from an earlier try, and every grant is its own row. The notice now names the role and hotel
 * that were given and the roles the person already had there.
 */
export function grantNotice(roleLabel: string, hotelName: string | null, earlier: string[]): string {
  const where = hotelName ? ` (${hotelName})` : '';
  const had = [...new Set(earlier.filter(r => r !== roleLabel))];
  return `${roleLabel} rolü verildi${where}.` + (had.length
    ? ` Bu kişinin burada ayrıca ${had.join(', ')} rolü var, gerekmiyorsa listeden kaldırın.` : '');
}
