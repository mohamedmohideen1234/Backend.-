
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const RATE_PER_KM = 10;

// Local JSON file storage (no external database required)
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

// ---------- Master Data (Matches RapidGo Frontend) ----------
const LOCATIONS = [
  { id: 'tnagar', name: 'T. Nagar', sub: 'Panagal Park / Pondy Bazaar', lat: 13.0418, lng: 80.2341 },
  { id: 'annanagar', name: 'Anna Nagar', sub: 'Tower Park / 2nd Avenue', lat: 13.0850, lng: 80.2101 },
  { id: 'adyar', name: 'Adyar', sub: 'Sardar Patel Road / Signal', lat: 13.0040, lng: 80.2570 },
  { id: 'marina', name: 'Marina Beach', sub: 'Lighthouse Promenade', lat: 13.0542, lng: 80.2837 },
  { id: 'central', name: 'Chennai Central', sub: 'Railway Station & Metro', lat: 13.0825, lng: 80.2750 },
  { id: 'airport', name: 'Chennai Airport', sub: 'Meenambakkam Terminal', lat: 12.9900, lng: 80.1693 },
  { id: 'guindy', name: 'Guindy', sub: 'Metro & Race Course', lat: 13.0067, lng: 80.2206 },
  { id: 'velachery', name: 'Velachery', sub: 'Main Road / MRTS Hub', lat: 12.9758, lng: 80.2205 }
];

const VEHICLES = [
  { id: 'bike-activa', category: 'Bike', name: 'Honda Activa 6G', seats: 1, etaMin: 2, tag: 'Quickest', ratePerKm: RATE_PER_KM, speedKmh: 28, desc: 'Smooth scooter for fast solo trips' },
  { id: 'bike-apache', category: 'Bike', name: 'TVS Apache RTR 160', seats: 1, etaMin: 3, tag: 'Sporty', ratePerKm: RATE_PER_KM, speedKmh: 28, desc: 'Beat city traffic with ease' },
  { id: 'bike-pulsar', category: 'Bike', name: 'Bajaj Pulsar 150', seats: 1, etaMin: 4, tag: 'Popular', ratePerKm: RATE_PER_KM, speedKmh: 28, desc: 'Comfortable pillion ride' },
  { id: 'auto-bajaj', category: 'Auto', name: 'Bajaj RE Compact', seats: 3, etaMin: 3, tag: 'Best Value', ratePerKm: RATE_PER_KM, speedKmh: 22, desc: 'Classic spacious 3-wheeler' },
  { id: 'auto-piaggio', category: 'Auto', name: 'Piaggio Ape City', seats: 3, etaMin: 5, tag: 'Roomy', ratePerKm: RATE_PER_KM, speedKmh: 22, desc: 'Wide cabin for small bags' },
  { id: 'car-dzire', category: 'Car', name: 'Maruti Suzuki Swift Dzire', seats: 4, ac: true, etaMin: 4, tag: 'Comfort', ratePerKm: RATE_PER_KM, speedKmh: 26, desc: 'AC sedan for relaxed travel' },
  { id: 'car-aura', category: 'Car', name: 'Hyundai Aura', seats: 4, ac: true, etaMin: 5, tag: 'Premium', ratePerKm: RATE_PER_KM, speedKmh: 26, desc: 'Quiet cabin & extra legroom' },
  { id: 'car-etios', category: 'Car', name: 'Toyota Etios', seats: 4, ac: true, etaMin: 6, tag: 'Extra Boot', ratePerKm: RATE_PER_KM, speedKmh: 26, desc: 'Great for airport drops' }
];

const CAPTAINS = [
  { name: 'Karthik Raj', phone: '9840112233', rating: 4.9, plate: 'TN-09-CR-4821' },
  { name: 'Suresh Babu', phone: '9840445566', rating: 4.8, plate: 'TN-01-BP-7734' },
  { name: 'Vikram S.', phone: '9840778899', rating: 4.9, plate: 'TN-07-AK-2190' },
  { name: 'Prakash M.', phone: '9840334455', rating: 4.7, plate: 'TN-02-DR-6512' }
];

const ALLOWED_STATUSES = ['confirmed', 'arriving', 'in_progress', 'completed', 'cancelled'];

// ---------- Persistence Helpers ----------
function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify({ rides: [], feedback: [] }, null, 2));
  }
}

function readStore() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
  } catch (err) {
    return { rides: [], feedback: [] };
  }
}

function writeStore(data) {
  ensureStore();
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2));
}

// ---------- Utility Functions ----------
function haversineKm(a, b) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  const straight = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.max(1.0, Math.round(straight * 1.28 * 10) / 10);
}

function calculateFareDetails(pickup, drop, vehicle, distanceOverride = null) {
  const hasOverride = typeof distanceOverride === 'number' && !Number.isNaN(distanceOverride) && distanceOverride > 0;
  const distanceKm = hasOverride
    ? Math.round(Math.min(100, Math.max(1, distanceOverride)) * 10) / 10
    : pickup.id === drop.id
      ? 0
      : haversineKm(pickup, drop);

  const totalFare = Math.round(distanceKm * RATE_PER_KM);
  const speedKmh = vehicle ? vehicle.speedKmh : 26;
  const etaMins = distanceKm > 0 ? Math.max(4, Math.round((distanceKm / speedKmh) * 60)) : 0;

  return {
    distanceKm,
    ratePerKm: RATE_PER_KM,
    totalFare,
    currency: 'INR',
    etaMins
  };
}

function generateRideId() {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `RG-${num}`;
}

function pickCaptain() {
  return CAPTAINS[Math.floor(Math.random() * CAPTAINS.length)];
}

// ---------- API Routes ----------

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'RapidGo API',
    ratePerKm: RATE_PER_KM,
    timestamp: new Date().toISOString()
  });
});

// Get all Chennai pickup/drop locations
app.get('/api/locations', (req, res) => {
  res.json({ count: LOCATIONS.length, locations: LOCATIONS });
});

// Get vehicles (optional ?category=Bike|Auto|Car)
app.get('/api/vehicles', (req, res) => {
  const { category } = req.query;
  const filtered = category && category !== 'All'
    ? VEHICLES.filter((v) => v.category.toLowerCase() === String(category).toLowerCase())
    : VEHICLES;
  res.json({ count: filtered.length, ratePerKm: RATE_PER_KM, vehicles: filtered });
});

// Estimate fare at ₹10 per km
app.post('/api/fare/estimate', (req, res) => {
  const { pickupId, dropId, vehicleId, distanceOverride } = req.body || {};

  const pickup = LOCATIONS.find((l) => l.id === pickupId);
  const drop = LOCATIONS.find((l) => l.id === dropId);
  const vehicle = VEHICLES.find((v) => v.id === vehicleId) || VEHICLES[0];

  if (!pickup || !drop) {
    return res.status(400).json({ error: 'Valid pickupId and dropId are required.' });
  }

  const estimate = calculateFareDetails(
    pickup,
    drop,
    vehicle,
    distanceOverride !== undefined && distanceOverride !== null ? Number(distanceOverride) : null
  );

  res.json({
    pickup,
    drop,
    vehicle,
    ...estimate
  });
});

// Book a new ride
app.post('/api/rides', (req, res) => {
  const {
    customer,
    vehicleId,
    pickupId,
    dropId,
    landmark = '',
    distanceOverride = null
  } = req.body || {};

  if (!customer || !customer.name || String(customer.name).trim().length < 2) {
    return res.status(400).json({ error: 'Customer full name is required (at least 2 characters).' });
  }
  if (!customer.phone || !/^\d{10}$/.test(String(customer.phone).trim())) {
    return res.status(400).json({ error: 'Valid 10-digit Indian mobile number is required.' });
  }

  const vehicle = VEHICLES.find((v) => v.id === vehicleId);
  const pickup = LOCATIONS.find((l) => l.id === pickupId);
  const drop = LOCATIONS.find((l) => l.id === dropId);

  if (!vehicle) return res.status(400).json({ error: 'Valid vehicleId is required.' });
  if (!pickup || !drop) return res.status(400).json({ error: 'Valid pickupId and dropId are required.' });

  const fareDetails = calculateFareDetails(
    pickup,
    drop,
    vehicle,
    distanceOverride !== undefined && distanceOverride !== null ? Number(distanceOverride) : null
  );

  if (fareDetails.distanceKm <= 0) {
    return res.status(400).json({ error: 'Pickup and drop cannot be identical without a distanceOverride.' });
  }

  const ride = {
    id: generateRideId(),
    status: 'confirmed',
    otp: String(Math.floor(1000 + Math.random() * 9000)),
    customer: {
      name: String(customer.name).trim(),
      phone: String(customer.phone).trim(),
      email: customer.email ? String(customer.email).trim() : '',
      gender: customer.gender || 'Prefer not to say',
      emergency: customer.emergency ? String(customer.emergency).trim() : '',
      comforts: Array.isArray(customer.comforts) ? customer.comforts : []
    },
    vehicle,
    pickup,
    drop,
    landmark: String(landmark).trim(),
    captain: pickCaptain(),
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&origin=${pickup.lat},${pickup.lng}&destination=${drop.lat},${drop.lng}&travelmode=driving`,
    ...fareDetails,
    createdAt: new Date().toISOString()
  };

  const store = readStore();
  store.rides.push(ride);
  writeStore(store);

  res.status(201).json({
    message: 'Ride confirmed successfully.',
    ride
  });
});

// List all rides
app.get('/api/rides', (req, res) => {
  const store = readStore();
  res.json({
    count: store.rides.length,
    rides: store.rides.slice().reverse()
  });
});

// Get a single ride
app.get('/api/rides/:id', (req, res) => {
  const store = readStore();
  const ride = store.rides.find((r) => r.id === req.params.id);
  if (!ride) return res.status(404).json({ error: 'Ride not found.' });
  res.json({ ride });
});

// Update ride status
app.patch('/api/rides/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_STATUSES.includes(status)) {
    return res.status(400).json({
      error: `Invalid status. Allowed values: ${ALLOWED_STATUSES.join(', ')}`
    });
  }

  const store = readStore();
  const ride = store.rides.find((r) => r.id === req.params.id);
  if (!ride) return res.status(404).json({ error: 'Ride not found.' });

  ride.status = status;
  ride.updatedAt = new Date().toISOString();
  writeStore(store);

  res.json({ message: 'Ride status updated.', ride });
});

// Submit customer feedback
app.post('/api/feedback', (req, res) => {
  const {
    rideId = null,
    name = 'Guest Rider',
    vehicle = '',
    route = '',
    fare = 0,
    rating,
    tags = [],
    comment = ''
  } = req.body || {};

  const numRating = Number(rating);
  if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
  }

  const entry = {
    id: `FB-${Date.now()}`,
    rideId,
    name: String(name).trim() || 'Guest Rider',
    vehicle: String(vehicle).trim(),
    route: String(route).trim(),
    fare: Number(fare) || 0,
    rating: numRating,
    tags: Array.isArray(tags) ? tags.map(String) : [],
    comment: String(comment).trim(),
    createdAt: new Date().toISOString()
  };

  const store = readStore();
  store.feedback.push(entry);
  writeStore(store);

  res.status(201).json({
    message: 'Feedback submitted. Thank you for riding with RapidGo!',
    feedback: entry
  });
});

// Get all customer feedback + average rating
app.get('/api/feedback', (req, res) => {
  const store = readStore();
  const count = store.feedback.length;
  const averageRating = count
    ? Math.round((store.feedback.reduce((sum, f) => sum + f.rating, 0) / count) * 10) / 10
    : 0;

  res.json({
    count,
    averageRating,
    feedback: store.feedback.slice().reverse()
  });
});

// Fallback for SPA / PWA frontend
app.get('*', (req, res) => {
  const indexFile = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexFile)) {
    return res.sendFile(indexFile);
  }
  res.json({
    message: 'RapidGo API is running. Place your frontend files (index.html, manifest.json, sw.js) inside the ./public folder.',
    endpoints: [
      'GET  /api/health',
      'GET  /api/locations',
      'GET  /api/vehicles?category=Bike|Auto|Car',
      'POST /api/fare/estimate',
      'POST /api/rides',
      'GET  /api/rides',
      'GET  /api/rides/:id',
      'PATCH /api/rides/:id/status',
      'POST /api/feedback',
      'GET  /api/feedback'
    ]
  });
});

// ---------- Start Server ----------
app.listen(PORT, () => {
  ensureStore();
  console.log(`RapidGo server running at http://localhost:${PORT}`);
  console.log(`Fare rate: ₹${RATE_PER_KM}/km | API ready at http://localhost:${PORT}/api/health`);
});
