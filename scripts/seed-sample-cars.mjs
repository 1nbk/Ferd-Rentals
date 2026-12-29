// Adds one clearly labelled sample record for each of the first cars.
// Prices are the owner's. Type, gearbox and seats are samples.
// Run `npm run pictures` afterwards to add the pictures.
import { connect } from './lib/db.mjs';

const cars = [
  { make: 'Ford', model: 'F-150', type: 'Pickup', cedis: 2500 },
  { make: 'Mercedes-Benz', model: 'C300', type: 'Saloon', cedis: 2000 },
  { make: 'Hyundai', model: 'Elantra', type: 'Saloon', cedis: 1000 },
  { make: 'Toyota', model: 'Corolla', type: 'Saloon', cedis: 1000 },
  { make: 'BMW', model: 'X3', type: 'SUV', cedis: 1500 },
];

const db = await connect();
try {
  for (const car of cars) {
    const name = `${car.make} ${car.model}`;
    const found = await db.query('select 1 from public.cars where make = $1 and model = $2 limit 1', [car.make, car.model]);
    if (found.rowCount) { console.log(`Already there: ${name}`); continue; }
    await db.query(`insert into public.cars (make, model, car_type, transmission, seats, features, description,
          daily_price_pesewas, is_hidden, has_sample_details)
        values ($1, $2, $3, 'automatic', 5, array['Sample feature'],
          'SAMPLE DETAILS. The year, type, gearbox, seats and features are still to be confirmed.', $4, false, true)`,
      [car.make, car.model, car.type, car.cedis * 100]);
    console.log(`Added sample: ${name}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
