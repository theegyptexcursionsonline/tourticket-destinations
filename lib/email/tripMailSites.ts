/**
 * The sites whose guests this service writes to before and after a trip. The main site and the
 * other tour sites keep their bookings in the same database and write to their guests themselves.
 */
export const TRIP_MAIL_SITES: readonly string[] = [
  'aswan-excursions',
  'cairo-excursions-online',
  'dahab-excursions',
  'el-gouna',
  'hurghada-excursions-online',
  'hurghada-speedboat',
  'luxor-excursions',
  'makadi-bay',
  'marsa-alam-excursions',
  'sharm-excursions-online',
];
