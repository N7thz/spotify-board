import type { NextConfig } from 'next';

const config: NextConfig = {
  // abrir por http://127.0.0.1:3010 também (o padrão do dev server só libera localhost)
  allowedDevOrigins: ['127.0.0.1'],
};

export default config;
