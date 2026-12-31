import type { NextConfig } from "next";
import path from "path";

const dateFnsRoot = path.join(process.cwd(), "node_modules", "date-fns");
const toDateMjs = path.join(dateFnsRoot, "toDate.mjs");
const toDateJs = path.join(dateFnsRoot, "toDate.js");
const certificateFontFiles = [
  "ethiopic-400",
  "latin-400",
  "latin-ext-400",
  "ethiopic-700",
  "latin-700",
  "latin-ext-700",
].map(
  (variant) =>
    `./node_modules/@fontsource/noto-sans-ethiopic/files/noto-sans-ethiopic-${variant}-normal.woff2`,
).concat([
  "./node_modules/@fontsource/great-vibes/files/great-vibes-latin-400-normal.woff2",
  "./node_modules/@fontsource/great-vibes/files/great-vibes-latin-ext-400-normal.woff2",
]);
const certificateAssets = certificateFontFiles.concat([
  "./public/images/pba-certificate-logo.png",
  "./public/fonts/GeezAble.ttf",
]);

const nextConfig: NextConfig = {
  /* config options here */
  // Performance optimizations
  compress: true,
  poweredByHeader: false,

  // Fix date-fns ESM resolution: _lib imports ../toDate.mjs but package ships toDate.js
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      [toDateMjs]: toDateJs,
    };
    return config;
  },

  turbopack: {
    resolveAlias: {
      [toDateMjs]: toDateJs,
    },
  },

  // Experimental features for better code splitting
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },

  outputFileTracingIncludes: {
    "/api/chapters/*/translation": ["./content/courses/genesis/chapters/*-ti.md"],
    "/api/certificates/me": certificateAssets,
    "/api/exam/submit": certificateAssets,
    "/api/chapters/mark-completed": certificateAssets,
    "/api/assignments/submit": certificateAssets,
    "/api/admin/assignments/grade": certificateAssets,
  },
  
  // Image optimization
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    qualities: [75, 95], // Add quality 95 to supported qualities
  },
  
  // Redirect common typos to correct paths
  async redirects() {
    return [
      { source: '/dashbaord', destination: '/dashboard', permanent: true },
      { source: '/1929', destination: '/crash-1929', permanent: false },
      { source: '/Johnyohannes', destination: '/johnyohannes', permanent: false },
    ];
  },

  // Headers for security and performance
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Performance headers
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          // Security headers
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()'
          },
          // HSTS - Force HTTPS (only in production)
          ...(process.env.NODE_ENV === 'production' ? [{
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload'
          }] : []),
          // Content Security Policy - Allow necessary sources
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              // Allow Vercel Live feedback in development only
              "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://*.supabase.co https://*.supabase.in https://vercel.live https://assets.vercel.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://vercel.live",
              "font-src 'self' https://fonts.gstatic.com https://vercel.live https://assets.vercel.com data:",
              "img-src 'self' data: https: blob:",
              "connect-src 'self' https://*.supabase.co https://*.supabase.in wss://*.supabase.co wss://*.supabase.in https://vercel.live wss://vercel.live https://*.pusher.com wss://*.pusher.com https://vercel.com https://assets.vercel.com",
              "frame-src 'self' https://vercel.live https://www.youtube.com https://www.youtube-nocookie.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'self'",
              "upgrade-insecure-requests"
            ].join('; ')
          },
        ],
      },
    ];
  },
};

export default nextConfig;
