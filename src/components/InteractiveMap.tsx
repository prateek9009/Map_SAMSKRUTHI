"use client";

import { MapContainer, ImageOverlay, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Assuming these SVG assets exist in the /public/icons folder
const pointIconA = new L.Icon({
  iconUrl: "/icons/point-a.svg",
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const pointIconB = new L.Icon({
  iconUrl: "/icons/point-b.svg",
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

export default function InteractiveMap() {
  // Define coordinate bounds mapping exactly to the image resolution.
  // Using 1080x1920 to map an image with 1080 height and 1920 width.
  // L.CRS.Simple maps bounds as [[y1, x1], [y2, x2]].
  const bounds: L.LatLngBoundsExpression = [
    [0, 0],
    [1080, 1920],
  ];

  return (
    <div className="w-screen h-screen z-0 relative">
      <MapContainer
        crs={L.CRS.Simple}
        bounds={bounds}
        maxBounds={bounds}
        maxZoom={2} // Allow zooming in slightly
        minZoom={-1} // Allow zooming out
        scrollWheelZoom={true}
        zoomControl={true}
        className="w-full h-full bg-[#1e1e1e]" // Dark background out-of-bounds
        style={{ height: "100%", width: "100%" }}
      >
        <ImageOverlay
          url="/custom-map.png"
          bounds={bounds}
        />

        {/* Example Marker 1 */}
        <Marker position={[540, 960]} icon={pointIconA}>
          <Popup>
            <div className="text-center font-sans tracking-tight">
              <h3 className="font-bold text-lg mb-0.5 text-gray-900">Main Hub</h3>
              <p className="text-sm text-gray-600 m-0 leading-tight">Center of the event space.</p>
            </div>
          </Popup>
        </Marker>

        {/* Example Marker 2 */}
        <Marker position={[200, 300]} icon={pointIconB}>
          <Popup>
            <div className="text-center font-sans tracking-tight">
              <h3 className="font-bold text-lg mb-0.5 text-gray-900">Entrance</h3>
              <p className="text-sm text-gray-600 m-0 leading-tight">Welcome zone.</p>
            </div>
          </Popup>
        </Marker>
      </MapContainer>
    </div>
  );
}
