import type { MetadataRoute } from 'next';

/** The name and icon when someone adds the website to their phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'FerdsRental', short_name: 'FerdsRental', start_url: '/', display: 'browser', background_color: '#10233d', theme_color: '#10233d',
    icons: [192, 512].map((size) => ({ src: `/images/app-icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })) };
}
