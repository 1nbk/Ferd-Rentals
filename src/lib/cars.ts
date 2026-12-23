import 'server-only';
import { createPublicClient } from './supabase/public';
import { clock, type Settings, type Trip } from './trip';

export type Car = {
  car_id: string;
  make: string;
  model: string;
  year: number | null;
  car_type: string | null;
  transmission: 'automatic' | 'manual' | null;
  seats: number | null;
  features: string[];
  description: string | null;
  daily_price_pesewas: number;
  has_sample_details: boolean;
  photos: { src: string; alt: string; is_sample: boolean }[];
  available: number;
  rental_days: number | null;
  rental_total_pesewas: number | null;
};
type Row = Omit<Car, 'photos'> & { photos: { path: string; alt: string; is_sample: boolean }[] };

/** `problem` is safe to show. `datesProblem` means other dates would fix it. */
export type CarResult = { cars: Car[]; problem?: undefined } | { cars: null; problem: string; datesProblem: boolean };

// Used only if the settings can't be read. The database still checks the real ones.
const usual: Settings = { opens: '07:00', closes: '20:00', returnOpens: '07:00', returnCloses: '20:00', noticeMinutes: 240 };

export async function loadSettings(): Promise<Settings> {
  const { data, error } = await createPublicClient(60).from('business_settings')
    .select('pickup_opens, pickup_closes, return_opens, return_closes, min_notice_minutes').single();
  if (error) {
    console.error('Could not load settings:', error.message);
    return usual;
  }
  const time = (value: string) => value.slice(0, 5);
  return {
    opens: time(data.pickup_opens), closes: time(data.pickup_closes),
    returnOpens: time(data.return_opens), returnCloses: time(data.return_closes), noticeMinutes: data.min_notice_minutes,
  };
}

function explain(key: string | undefined, settings: Settings): string | null {
  if (key === 'bad_times') return 'The return must be after the pickup.';
  if (key === 'pickup_hours') return `Pickups are between ${clock(settings.opens)} and ${clock(settings.closes)}.`;
  if (key === 'return_hours') return `Returns are between ${clock(settings.returnOpens)} and ${clock(settings.returnCloses)}.`;
  if (key === 'short_notice') {
    return `We need at least ${settings.noticeMinutes / 60} hours' notice. Please choose a later pickup.`;
  }
  return null;
}

export async function browseCars(settings: Settings, trip: Trip | null, car?: string): Promise<CarResult> {
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc('browse_cars', {
    p_pickup: trip?.pickup ?? null, p_return: trip?.back ?? null, p_car: car ?? null,
  });
  if (error) {
    const reason = explain(error.hint ?? undefined, settings);
    if (!reason) console.error('Could not load cars:', error.message);
    return { cars: null, problem: reason ?? "We can't load the cars right now. Please try again in a moment.", datesProblem: !!reason };
  }
  const files = supabase.storage.from('car-photos');
  return {
    cars: (data as Row[]).map((row) => ({
      ...row,
      photos: row.photos.map(({ path, ...photo }) => ({ ...photo, src: files.getPublicUrl(path).data.publicUrl })),
    })),
  };
}

export function sampleLabel(car: Car): string | null {
  const picture = car.photos.some((photo) => photo.is_sample);
  if (picture && car.has_sample_details) return 'Sample picture and details';
  if (picture) return 'Sample picture';
  return car.has_sample_details ? 'Sample details' : null;
}
