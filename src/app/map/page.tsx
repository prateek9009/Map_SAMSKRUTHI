'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Map, { NavigationControl, Marker, Popup, Source, Layer, MapRef } from 'react-map-gl/maplibre';
import maplibregl from 'maplibre-gl';
import type { CircleLayerSpecification, LineLayerSpecification, GeoJSONSourceSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

// Festival stages/locations
const LOCATIONS = [
  {
    id: 'main-stage',
    latitude: 13.050936,
    longitude: 77.716622,
    title: 'BIJLI BOULEVARD',
    description: 'The center of the festival where headliners perform.',
    icon: '/icons/stage.svg',
  },
  {
    id: 'stage-2',
    latitude: 13.049180,
    longitude: 77.716558,
    title: 'HAWA HAWAII',
    description: 'Second performance stage for live acts and shows.',
    icon: '/icons/stage.svg',
  },
  {
    id: 'registration-desk',
    latitude: 13.050525,
    longitude: 77.717828,
    title: 'Registration Desk',
    description: 'Get your wristbands and festival guides here.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'admission-block',
    latitude: 13.050369,
    longitude: 77.714783,
    title: 'Admission Office',
    description: 'Main admission area for the venue.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'mech-block',
    latitude: 13.050150,
    longitude: 77.715503,
    title: 'Mech Block',
    description: 'Mechanical Engineering Block.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'registration-desk-2',
    latitude: 13.050758,
    longitude: 77.717864,
    title: 'Registration Desk 2',
    description: 'Get your wristbands and festival guides here.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'gate-1',
    latitude: 13.050808,
    longitude: 77.717669,
    title: 'Gate 1 (Student Entry)',
    description: 'Main Entrance Gate.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'gate-2',
    latitude: 13.051558,
    longitude: 77.717239,
    title: 'GATE 2 (Myntra entry)',
    description: 'Secondary Entrance Gate.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'pu-block',
    latitude: 13.051014,
    longitude: 77.715989,
    title: 'PU Block',
    description: 'Pre-University Block.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'food-court',
    latitude: 13.051067,
    longitude: 77.717458,
    title: 'Food Court',
    description: 'Grab a bite and relax.',
    icon: '/icons/registration.svg',
  },
  {
    id: 'myntra-activity-zone',
    latitude: 13.051461,
    longitude: 77.716933,
    title: 'MYNTRA ACTIVITY ZONE',
    description: 'Myntra sponsored activity area.',
    icon: '/icons/registration.svg',
  },
];

// Default camera view — used for initialViewState and the Fly Home button
const HOME_VIEW = {
  longitude: 77.719886,
  latitude: 13.050111,
  zoom: 16,
  pitch: 60,
  bearing: -90,
};

interface UserLocation {
  latitude: number;
  longitude: number;
  accuracy: number; // metres
  heading: number | null;
}

// MapLibre layer spec for the accuracy circle
const accuracyLayerSpec: CircleLayerSpecification = {
  id: 'user-accuracy-circle',
  type: 'circle',
  source: 'user-location',
  paint: {
    // Exponential interpolation so the circle scales with the map zoom
    // to represent the accuracy radius in real-world metres.
    'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 0, 0, 20, 200],
    'circle-color': '#4f93f5',
    'circle-opacity': 0.15,
    'circle-stroke-color': '#4f93f5',
    'circle-stroke-width': 1,
    'circle-stroke-opacity': 0.4,
  },
};

// ── Campus boundary — neon glow effect (two stacked layers) ──────────────────
// Outer halo: wide + blurred to create the bloom glow
const boundaryGlowLayer: LineLayerSpecification = {
  id: 'campus-boundary-glow',
  type: 'line',
  source: 'campus-boundary',
  paint: {
    'line-color': '#22c55e',
    'line-width': 18,
    'line-blur': 8,
    'line-opacity': 0.55,
  },
};

// Inner core: sharp thin line on top for the bright neon edge
const boundaryCoreLayer: LineLayerSpecification = {
  id: 'campus-boundary-core',
  type: 'line',
  source: 'campus-boundary',
  paint: {
    'line-color': '#4ade80',
    'line-width': 5,
    'line-blur': 0,
    'line-opacity': 0.9,
  },
};

export default function FestivalMap() {
  const [selectedLocation, setSelectedLocation] = useState<typeof LOCATIONS[0] | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [trackingStatus, setTrackingStatus] = useState<'idle' | 'requesting' | 'active' | 'error'>('idle');
  const [followUser, setFollowUser] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null);

  const mapRef = useRef<MapRef>(null);
  const watchIdRef = useRef<number | null>(null);

  // ── Sprite-missing suppressor ────────────────────────────────────────────
  // Uses the {width,height,data} plain-object form (MapLibre v5 StyleImageInterface)
  // which is accepted synchronously in the styleimagemissing handler, preventing
  // MapLibre from logging the console warning.
  const onMapLoad = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;

    const handler = (e: { id: string }) => {
      if (!map.hasImage(e.id)) {
        // 1×1 fully-transparent pixel — plain object, no browser API needed
        map.addImage(e.id, { width: 1, height: 1, data: new Uint8ClampedArray(4) });
      }
    };

    map.on('styleimagemissing', handler);
    // Re-attach after style reloads (e.g. on tile theme switch)
    map.on('styledata', () => {
      map.off('styleimagemissing', handler);
      map.on('styleimagemissing', handler);
    });
  }, []);

  // ── Live location tracking ────────────────────────────────────────────────
  const startTracking = useCallback(() => {
    if (!navigator.geolocation) {
      setTrackingError('Geolocation is not supported by your browser.');
      setTrackingStatus('error');
      return;
    }

    setTrackingStatus('requesting');
    setTrackingError(null);
    setFollowUser(true); // Auto-follow when tracking starts

    // ── Request compass permission for iOS 13+ ──
    if (typeof (window as any).DeviceOrientationEvent?.requestPermission === 'function') {
      (window as any).DeviceOrientationEvent.requestPermission()
        .then((state: string) => { if (state !== 'granted') console.warn('Compass permission denied'); })
        .catch(console.error);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const loc: UserLocation = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
        };
        setUserLocation(loc);
        setTrackingStatus('active');
      },
      (err) => {
        setTrackingStatus('error');
        setTrackingError(
          err.code === 1
            ? 'Location permission denied.'
            : err.code === 2
              ? 'Position unavailable. Check your GPS.'
              : 'Location request timed out.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, []);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTrackingStatus('idle');
    setFollowUser(false);
    setUserLocation(null);
    setTrackingError(null);
  }, []);

  // ── Compass device orientation listener ──
  useEffect(() => {
    let lastHeading: number | null = null;

    const handleOrientation = (e: any) => {
      let newHeading: number | null = null;
      // iOS webkit compass
      if (typeof e.webkitCompassHeading === 'number') {
        newHeading = e.webkitCompassHeading;
      }
      // Android / absolute orientation
      else if (e.absolute && typeof e.alpha === 'number') {
        newHeading = 360 - e.alpha;
      }

      if (newHeading !== null) {
        // Dampen sensitivity: only update if changed by > 3 degrees to prevent micro-jitter
        if (lastHeading !== null) {
          const diff = Math.abs(newHeading - lastHeading);
          const shortestDiff = Math.min(diff, 360 - diff); // Account for 359->1 boundary
          if (shortestDiff < 3) return; // Drop tiny noisy movements
        }
        setDeviceHeading(newHeading);
        lastHeading = newHeading;
      }
    };
    window.addEventListener('deviceorientationabsolute', handleOrientation);
    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, []);

  // Smooth pan to user whenever followUser is on and continuous position updates arrive
  useEffect(() => {
    if (followUser && userLocation && mapRef.current) {
      // Base tracking options: snappy, linear glide
      const cameraConfig: maplibregl.EaseToOptions = {
        center: [userLocation.longitude, userLocation.latitude],
        zoom: 18.5, // optimal tight zoom for walking
        duration: 900, // Slightly longer than 800 for buttery interpolation
        easing: (t) => t, // Linear easing prevents start/stop stuttering
        essential: true,
      };

      // ── Supercharged UX: 3D Navigation Mode ──
      // If we detect movement heading, auto-rotate the map to face forward and tilt for 3D view
      if (userLocation.heading !== null && !isNaN(userLocation.heading)) {
        cameraConfig.bearing = userLocation.heading;
        cameraConfig.pitch = 65; // High tilt for immersive 'navigation app' feel
      } else {
        // When standing still, gentle tilt to retain context without extreme perspective
        cameraConfig.pitch = 45;
      }

      mapRef.current.easeTo(cameraConfig);
    }
  }, [userLocation, followUser]);

  // ── Fly Home ─────────────────────────────────────────────────────────────
  const flyHome = useCallback(() => {
    mapRef.current?.flyTo({
      center: [HOME_VIEW.longitude, HOME_VIEW.latitude],
      zoom: HOME_VIEW.zoom,
      pitch: HOME_VIEW.pitch,
      bearing: HOME_VIEW.bearing,
      duration: 2000,
      essential: true,
    });
    setFollowUser(false);
  }, []);

  // Auto-request location on page load
  useEffect(() => { startTracking(); }, [startTracking]);

  // Cleanup watcher on unmount
  useEffect(() => () => { if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current); }, []);

  // Build GeoJSON for the accuracy ring source
  const accuracyGeoJSON: GeoJSONSourceSpecification = {
    type: 'geojson',
    data: userLocation
      ? {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [userLocation.longitude, userLocation.latitude] },
        properties: { accuracy: userLocation.accuracy },
      }
      : { type: 'FeatureCollection', features: [] },
  };

  const mapStyleUrl = `https://api.maptiler.com/maps/openstreetmap/style.json?key=${process.env.NEXT_PUBLIC_MAPTILER_KEY}`;

  // ── Status pill content ───────────────────────────────────────────────────
  const statusColors: Record<typeof trackingStatus, string> = {
    idle: 'bg-neutral-800/80 text-neutral-300',
    requesting: 'bg-yellow-500/20 text-yellow-300',
    active: 'bg-green-500/20 text-green-300',
    error: 'bg-red-500/20 text-red-300',
  };
  const statusDotColors: Record<typeof trackingStatus, string> = {
    idle: 'bg-neutral-500',
    requesting: 'bg-yellow-400 animate-pulse',
    active: 'bg-green-400 animate-pulse',
    error: 'bg-red-400',
  };
  const statusLabel: Record<typeof trackingStatus, string> = {
    idle: 'Location off',
    requesting: 'Getting location…',
    active: userLocation ? `±${Math.round(userLocation.accuracy)}m` : 'Tracking',
    error: trackingError ?? 'Error',
  };

  return (
    <div className="relative w-full h-[100dvh] bg-neutral-900">
      {/* ── Live Tracking FAB ── */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 pointer-events-none">
        {/* Status pill */}
        <div
          className={`pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold backdrop-blur-sm border border-white/10 shadow-lg transition-all ${statusColors[trackingStatus]}`}
        >
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${statusDotColors[trackingStatus]}`} />
          {statusLabel[trackingStatus]}
        </div>
      </div>

      {/* ── Bottom-left button stack ── */}
      <div className="absolute bottom-6 left-4 z-10 flex flex-col gap-2">
        {/* ── Fly Home / Recenter button ── */}
        <button
          id="fly-home"
          type="button"
          onClick={flyHome}
          title="Recenter map"
          className="w-12 h-12 rounded-full shadow-xl flex items-center justify-center transition-all active:scale-90 hover:scale-105 bg-white hover:bg-neutral-100 text-black border border-black/10 backdrop-blur-sm"
        >
          {/* Crosshair / home icon */}
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <line x1="12" y1="2" x2="12" y2="6" />
            <line x1="12" y1="18" x2="12" y2="22" />
            <line x1="2" y1="12" x2="6" y2="12" />
            <line x1="18" y1="12" x2="22" y2="12" />
          </svg>
        </button>
        {/* Main track / stop button */}
        <button
          id="tracking-toggle"
          type="button"
          onClick={trackingStatus === 'idle' || trackingStatus === 'error' ? startTracking : stopTracking}
          className={`w-12 h-12 rounded-full shadow-xl flex items-center justify-center transition-all active:scale-90 border border-white/20 backdrop-blur-sm ${trackingStatus === 'active'
            ? 'bg-green-500 text-white'
            : trackingStatus === 'requesting'
              ? 'bg-yellow-400 text-white animate-pulse'
              : trackingStatus === 'error'
                ? 'bg-red-500 text-white'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          title={trackingStatus === 'active' ? 'Stop tracking' : 'Start live tracking'}
        >
          {/* Location arrow icon */}
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8l7 4-5 4z" />
            {trackingStatus === 'active'
              ? <circle cx="12" cy="12" r="4" fill="white" opacity="0.3" />
              : null}
          </svg>
        </button>

        {/* Follow Me toggle — only visible while tracking */}
        {trackingStatus === 'active' && (
          <button
            id="follow-toggle"
            type="button"
            onClick={() => setFollowUser(f => !f)}
            className={`w-12 h-12 rounded-full shadow-xl flex items-center justify-center transition-all active:scale-90 border border-white/20 backdrop-blur-sm ${followUser
              ? 'bg-indigo-500 text-white'
              : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            title={followUser ? 'Unfollow (free scroll)' : 'Follow my location'}
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 2l3 7h7l-5.5 4 2 7L12 17l-6.5 3 2-7L2 9h7z" />
            </svg>
          </button>
        )}
      </div>

      <Map
        mapLib={maplibregl}
        ref={mapRef}
        initialViewState={HOME_VIEW}
        // Restrict panning to the festival venue boundary (+250m padding each side):
        //   SW: [77.711512, 13.046829]  NE: [77.723147, 13.053649]
        maxBounds={[[77.711512, 13.046829], [77.723147, 13.053649]]}
        mapStyle={mapStyleUrl}
        style={{ width: '100%', height: '100%' }}
        onLoad={onMapLoad}
        onDragStart={() => setFollowUser(false)}
      >
        <NavigationControl position="bottom-right" showCompass showZoom />

        {/* ── Campus boundary (neon glow) — rendered first, beneath all markers ── */}
        <Source id="campus-boundary" type="geojson" data="/data/campusBoundary.json">
          <Layer {...boundaryGlowLayer} />
          <Layer {...boundaryCoreLayer} />
        </Source>

        {/* ── Campus PDF Overlay ── */}
        <Source
          id="campus-pdf-overlay"
          type="image"
          url="/images/campus-map.png"
          // Scaled down by 10%
          coordinates={[
            [77.716094, 13.050500],
            [77.716331, 13.051644],
            [77.717778, 13.051436],
            [77.717458, 13.050164]
          ]}
        >
          <Layer
            id="campus-pdf-layer"
            type="raster"
            paint={{ 'raster-opacity': 0.85, 'raster-fade-duration': 0 }}
          />
        </Source>

        {/* ── Accuracy circle (MapLibre layer) ── */}
        {userLocation && (
          <Source id="user-location" {...accuracyGeoJSON}>
            <Layer {...accuracyLayerSpec} />
          </Source>
        )}

        {/* ── User location marker (dot when still, arrow when moving) ── */}
        {userLocation && (() => {
          const activeHeading = (userLocation.heading !== null && !Number.isNaN(userLocation.heading))
            ? userLocation.heading
            : deviceHeading;

          return (
            <Marker longitude={userLocation.longitude} latitude={userLocation.latitude} anchor="center">
              {activeHeading !== null ? (
                // ── Directional arrow — mapped instantly to compass or GPS heading ──
                <div
                  className="relative flex items-center justify-center transition-transform duration-300 ease-out"
                  style={{ transform: `rotate(${activeHeading}deg)` }}
                >
                  {/* Heading cone / beam behind the arrow */}
                  <div
                    className="absolute"
                    style={{
                      width: 0,
                      height: 0,
                      bottom: '100%',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      borderLeft: '10px solid transparent',
                      borderRight: '10px solid transparent',
                      borderBottom: '24px solid rgba(59,130,246,0.25)',
                    }}
                  />
                  {/* Navigation arrow SVG */}
                  <svg
                    viewBox="0 0 24 24"
                    className="w-8 h-8 drop-shadow-lg"
                    fill="#3b82f6"
                    stroke="white"
                    strokeWidth={1.5}
                  >
                    {/* Arrow pointing up (north) — CSS rotation handles compass heading */}
                    <path d="M12 2L19 20L12 16L5 20L12 2Z" />
                  </svg>
                </div>
              ) : (
                // ── Stationary: pulsing dot ──
                <div className="relative flex items-center justify-center">
                  <span className="absolute w-10 h-10 rounded-full bg-blue-400/30 animate-ping" />
                  <span className="w-4 h-4 rounded-full bg-blue-500 border-2 border-white shadow-lg shadow-blue-500/50" />
                </div>
              )}
            </Marker>
          );
        })()}

        {/* ── Festival stage markers ── */}
        {LOCATIONS.map((location) => (
          <Marker
            key={location.id}
            longitude={location.longitude}
            latitude={location.latitude}
            anchor="bottom"
            onClick={(e: { originalEvent: MouseEvent }) => {
              e.originalEvent.stopPropagation();
              setSelectedLocation(location);
            }}
          >
            <div className="p-3 cursor-pointer group flex flex-col items-center justify-center transition-transform hover:scale-110 active:scale-95">
              <div className="w-12 h-12 rounded-full bg-white shadow-lg flex items-center justify-center p-2 border-2 border-indigo-500">
                <img
                  src={location.icon}
                  alt={location.title}
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    e.currentTarget.src =
                      'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%234f46e5"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>';
                  }}
                />
              </div>
              <span className="mt-1 text-xs font-semibold text-white px-2 py-0.5 bg-black/60 rounded-md whitespace-nowrap shadow-sm opacity-90 group-hover:opacity-100">
                {location.title}
              </span>
            </div>
          </Marker>
        ))}


        <Marker longitude={77.719717} latitude={13.050044} anchor="center">
          <div className="pointer-events-none drop-shadow-xl z-20 opacity-90 w-48 md:w-72 transition-transform duration-300">
            <img
              src="/images/ep_logo.png"
              alt="EP Logo"
              className="w-full h-auto object-contain"
            />
          </div>
        </Marker>

        {/* ── Samskurthi Logo (Raw PNG Overlay) ── */}
        <Marker longitude={77.718000} latitude={13.052100} anchor="center">
          <div className="pointer-events-none drop-shadow-xl z-20 opacity-90 w-72 md:w-96 transition-transform duration-300">
            <img
              src="/images/Samskurthi_logo.png"
              alt="Samskurthi Logo"
              className="w-full h-auto object-contain"
            />
          </div>
        </Marker>

        {/* ── Bengaluru ILU Logo (Hovering over Main Stage) ── */}
        <Marker longitude={77.716622} latitude={13.050936} anchor="bottom">
          <div className="pointer-events-none drop-shadow-2xl z-30 opacity-95 w-36 md:w-56 transition-transform duration-300 -translate-y-20">
            <img
              src="/images/White_Bengaluru ILU (1).png"
              alt="Bengaluru ILU"
              className="w-full h-auto object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.5)]"
            />
          </div>
        </Marker>

        {/* ── Location popup ── */}
        {selectedLocation && (
          <Popup
            longitude={selectedLocation.longitude}
            latitude={selectedLocation.latitude}
            anchor="bottom"
            offset={50}
            onClose={() => setSelectedLocation(null)}
            closeOnClick={false}
            closeButton={false}
            className="z-50 text-gray-900"
            maxWidth="320px"
          >
            <div className="flex flex-col gap-2 p-2 min-w-[200px] relative">
              {/* ── Custom Larger Close Button ── */}
              <button
                onClick={() => setSelectedLocation(null)}
                className="absolute -top-1 -right-1 p-1 text-gray-400 hover:text-gray-800 bg-white/80 hover:bg-white rounded-full transition-all"
                aria-label="Close popup"
              >
                <svg viewBox="0 0 24 24" className="w-7 h-7" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>

              <h3 className="text-xl font-extrabold tracking-tight text-gray-900 leading-none pr-8">
                {selectedLocation.title}
              </h3>
              <p className="text-sm font-medium text-gray-600 mb-1 leading-snug">
                {selectedLocation.description}
              </p>
              <button
                type="button"
                className="mt-1 w-full inline-flex items-center justify-center py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-bold rounded-lg transition-colors"
                onClick={() => alert(`Generating route to ${selectedLocation.title}…`)}
              >
                <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                Route Here
              </button>
            </div>
          </Popup>
        )}
      </Map>
    </div>
  );
}
