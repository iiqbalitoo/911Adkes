export const previewStyles = {
  glassmorphism: {
    name: 'Glassmorphism',
    note: 'Transparan, blur, dan berlapis di atas foto hero.',
    className: 'style-glass',
  },
  neobrutalist: {
    name: 'Neobrutalist',
    note: 'Kontras tegas, border hitam, dan bayangan offset.',
    className: 'style-brutal',
  },
  neumorphism: {
    name: 'Neumorphism',
    note: 'Permukaan lembut dengan kedalaman cahaya dan bayangan.',
    className: 'style-neu',
  },
  skeuomorphism: {
    name: 'Skeuomorphism',
    note: 'Tekstur, panel, dan detail fisik yang terasa familiar.',
    className: 'style-skeuo',
  },
  minimalist: {
    name: 'Minimalist UI',
    note: 'Ruang lega, tipografi jelas, dan elemen seperlunya.',
    className: 'style-minimal',
  },
  editorial: {
    name: 'Editorial',
    note: 'Nuansa majalah dengan headline besar dan ritme asimetris.',
    className: 'style-editorial',
  },
  cyberpunk: {
    name: 'Cyberpunk',
    note: 'Aksen neon, grid teknis, dan energi digital.',
    className: 'style-cyber',
  },
  premium: {
    name: 'Premium Luxury',
    note: 'Editorial premium, ruang lega, warna warm neutral, dan garis visual yang lebih mewah.',
    className: 'style-luxury',
  },
  organic: {
    name: 'Organic Modern',
    note: 'Bentuk membulat, warna tenang, dan rasa yang lebih human.',
    className: 'style-organic',
  },
  // ============================================================
  // ARAH BARU — disusun dari reference: ui-ux-pro-max (colors.csv,
  // typography.csv, styles.csv) + high-end-visual-design,
  // minimalist-ui, industrial-brutalist-ui. Semua tetap berhijau.
  // ============================================================
  'editorial-inst': {
    name: 'Editorial Institusional',
    note: 'Serif display Fraunces, kertas krem, garis tegas. Kredibel untuk portal resmi.',
    className: 'style-editorial-inst',
  },
  civic: {
    name: 'Civic Product-Grade',
    note: 'Rapi dan padat informasi, hijau sebagai satu-satunya aksen. Terbaik untuk dashboard.',
    className: 'style-civic',
  },
  swiss: {
    name: 'Swiss Minimal',
    note: 'Grid ketat, tipografi grotesk, hairline, tanpa bayangan. Fokus murni ke isi.',
    className: 'style-swiss',
  },
  'brutal-green': {
    name: 'Neo-Brutalist Hijau',
    note: 'Border hitam 2px, bayangan offset, huruf kapital. Karakter kuat, beda dari portal kampus lain.',
    className: 'style-brutal-green',
  },
  'glass-refined': {
    name: 'Refined Glass',
    note: 'Lapisan kaca halus di atas foto, hijau pekat, bayangan berwarna. Elegan tanpa norak.',
    className: 'style-glass-refined',
  },
  'organic-warm': {
    name: 'Organic Warm',
    note: 'Beige hangat, hijau hutan, sudut lembut, tekstur kertas. Ramah dan manusiawi.',
    className: 'style-organic-warm',
  },
} as const;
