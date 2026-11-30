import { useCallback, useEffect, useRef, useState } from "react";

import {
  Car,
  RefreshCw,
  TrendingUp,
  ArrowUp,
  MessageCircle,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Star
} from "lucide-react";

import {
  MapContainer,
  TileLayer,
  Circle,
  Marker,
  Polyline,
  Popup,
  Tooltip,
  useMap
} from "react-leaflet";
import L from "leaflet";

import "leaflet/dist/leaflet.css";
import "./App.css";
import heroImage from "./assets/hero.png";

const API = "https://smart-mobility-ai-seven.vercel.app";

const LEVELS = ["NORMAL", "MODERATE", "HIGH", "CRITICAL"];

const SUGGESTIONS = [
  "Where should I drive right now?",
  "Which area has the highest demand?",
  "Which areas have too few drivers?"
];

function label(text) {
  return text.charAt(0) + text.slice(1).toLowerCase().replace("_", " ");
}

function money(amount) {
  return "₹" + new Intl.NumberFormat("en-IN").format(amount);
}

function errorText(data, fallback) {
  return typeof data?.detail === "string" ? data.detail : fallback;
}

function Pill({ level }) {
  return <span className={`pill ${level.toLowerCase()}`}>{label(level)}</span>;
}

const pickupIcon = L.divIcon({
  className: "pin",
  html: '<span class="pin-dot"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11]
});

const dropIcon = L.divIcon({
  className: "pin",
  html: '<span class="pin-square"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11]
});

function RideSummary({ ride, placeName }) {
  return (
    <>
      <div className="trip-route">
        <div><i className="dot" /><span>{placeName(ride.pickup, ride.pickup_coords)}</span></div>
        <div><i className="dot square" /><span>{placeName(ride.drop, ride.drop_coords)}</span></div>
      </div>

      <p className="customer">
        {ride.customer || "Customer"}
        {ride.customer_rating != null && (
          <span className="rating"><Star size={14} /> {ride.customer_rating}</span>
        )}
      </p>

      <dl className="ride-facts four">
        <div>
          <dt>Ride</dt>
          <dd>{ride.ride_type || "Standard"}</dd>
        </div>
        <div>
          <dt>Fare</dt>
          <dd className="fare-green">{ride.fare != null ? money(ride.fare) : "–"}</dd>
        </div>
        <div>
          <dt>Distance</dt>
          <dd>{ride.distance_km != null ? `${ride.distance_km} km` : "–"}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{ride.duration_min != null ? `${ride.duration_min} min` : "–"}</dd>
        </div>
      </dl>
    </>
  );
}

// Moves the map to the ride being viewed
function FocusMap({ ride }) {
  const map = useMap();
  const id = ride?.ride_id;

  useEffect(() => {
    const a = ride?.pickup_coords;
    const b = ride?.drop_coords;
    if (!a || !b || !Number.isFinite(Number(a.lat)) || !Number.isFinite(Number(a.lng)) || !Number.isFinite(Number(b.lat)) || !Number.isFinite(Number(b.lng))) return;
    map.fitBounds(
      [
        [Number(a.lat), Number(a.lng)],
        [Number(b.lat), Number(b.lng)]
      ],
      { padding: [60, 60], maxZoom: 15 }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, map]);

  return null;
}

function App() {

  const [city, setCity] = useState(null);
  const [demand, setDemand] = useState(null);
  const [matching, setMatching] = useState(null);
  const [surge, setSurge] = useState(null);
  const [placeNames, setPlaceNames] = useState({});

  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "Hello! I'm MoveAI Driver Assistant."
    }
  ]);

  const [chatLoading, setChatLoading] = useState(false);
  const chatRef = useRef(null);
  const inputRef = useRef(null);
  const [chatOpen, setChatOpen] = useState(false);

  // Ride requests from customers
  const [rides, setRides] = useState([]);
  const [requestIndex, setRequestIndex] = useState(0);
  const [routeLine, setRouteLine] = useState([]);
  const [busy, setBusy] = useState(false);
  const [rideError, setRideError] = useState("");

  // Fetch city simulation
  async function fetchCity() {
    const response = await fetch(`${API}/simulation/state`);
    if (!response.ok) throw new Error("City data unavailable");
    return response.json();
  }

  // Fetch all AI agent results
  async function fetchAgents() {

    const [d, m, s] = await Promise.all([
      fetch(`${API}/agents/demand`),
      fetch(`${API}/agents/matching`),
      fetch(`${API}/agents/surge`)
    ]);

    if (!d.ok || !m.ok || !s.ok) {
      throw new Error("Agent API failed");
    }

    const demandData = await d.json();
    const matchingData = await m.json();
    const surgeData = await s.json();

    setDemand(demandData);
    setMatching(matchingData);
    setSurge(surgeData);
  }

  // Refresh simulation and agents
  async function refreshDashboard(advance = false) {

    try {
      setLoading(true);

      if (advance) {
        const tick = await fetch(`${API}/simulation/tick`, {
          method: "POST"
        });

        if (!tick.ok) throw new Error("Simulation update failed");
      }

      const cityData = await fetchCity();

      setCity(cityData);

      await fetchAgents();

      setConnected(true);

    } catch (error) {

      console.error(error);
      setConnected(false);

    } finally {
      setLoading(false);
    }
  }

  // Automatic live updates
  useEffect(() => {

    let cancelled = false;

    async function update() {
      try {
        const tick = await fetch(`${API}/simulation/tick`, {
          method: "POST"
        });

        if (!tick.ok) throw new Error("Tick failed");

        const [cityResponse, d, m, s] = await Promise.all([
          fetch(`${API}/simulation/state`),
          fetch(`${API}/agents/demand`),
          fetch(`${API}/agents/matching`),
          fetch(`${API}/agents/surge`)
        ]);

        if (!cityResponse.ok || !d.ok || !m.ok || !s.ok) {
          throw new Error("Dashboard update failed");
        }

        const [cityData, demandData, matchingData, surgeData] =
          await Promise.all([
            cityResponse.json(),
            d.json(),
            m.json(),
            s.json()
          ]);

        if (!cancelled) {
          setCity(cityData);
          setDemand(demandData);
          setMatching(matchingData);
          setSurge(surgeData);
          setConnected(true);
        }

      } catch (error) {
        if (!cancelled) {
          setConnected(false);
          console.error(error);
        }
      }
    }

    refreshDashboard(false);

    const timer = setInterval(update, 5000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };

  }, []);

  // Keep the newest chat message in view (scrolls the chat box only)
  useEffect(() => {
    const box = chatRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, chatLoading, chatOpen]);

  // Focus the message box when the assistant opens
  useEffect(() => {
    if (chatOpen) inputRef.current?.focus();
  }, [chatOpen]);

  // Close the assistant with the Escape key
  useEffect(() => {
    if (!chatOpen) return;

    function onKeyDown(e) {
      if (e.key === "Escape") setChatOpen(false);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chatOpen]);

  // Chat with actual AI agent
  function sendMessage(e) {
    e.preventDefault();
    submitQuestion(question);
  }

  async function submitQuestion(text) {

    if (!text.trim() || chatLoading) return;

    const userQuestion = text.trim();

    setMessages(old => [
      ...old,
      { role: "user", text: userQuestion }
    ]);

    setQuestion("");
    setChatLoading(true);

    try {

      const response = await fetch(`${API}/agents/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          question: userQuestion
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Assistant unavailable");
      }

      setMessages(old => [
        ...old,
        { role: "assistant", text: data.answer }
      ]);

    } catch (error) {

      setMessages(old => [
        ...old,
        {
          role: "assistant",
          text: `Sorry, I couldn't process that request: ${error.message}`
        }
      ]);

    } finally {
      setChatLoading(false);
    }
  }

  // ---------- Customer ride requests ----------

  const fetchRides = useCallback(async () => {
    try {
      const response = await fetch(`${API}/rides`);
      if (!response.ok) throw new Error("Rides unavailable");
      setRides(await response.json());
    } catch (error) {
      console.error(error);
    }
  }, []);

  useEffect(() => {
    fetchRides();
    const timer = setInterval(fetchRides, 5000);
    return () => clearInterval(timer);
  }, [fetchRides]);

  // Requests still waiting for a driver (oldest first)
  const pendingRides = rides.filter(r => r.status === "REQUESTED");
  const pendingCount = pendingRides.length;

  // The trip the driver is currently doing
  const activeRide =
    rides.find(r => r.status === "ACCEPTED" || r.status === "IN_PROGRESS") || null;

  const safeIndex = Math.min(requestIndex, Math.max(pendingCount - 1, 0));
  const currentRequest = pendingRides[safeIndex] || null;

  // The ride shown on the map
  const focusRide = activeRide || currentRequest;
  const focusId = focusRide?.ride_id;

  // New customers keep sending requests (simulated)
  const pendingCountRef = useRef(0);

  useEffect(() => {
    pendingCountRef.current = pendingCount;
  }, [pendingCount]);

  useEffect(() => {

    async function incoming() {
      if (pendingCountRef.current >= 6) return;

      try {
        const response = await fetch(`${API}/rides/incoming`, { method: "POST" });
        if (response.ok) await fetchRides();
      } catch (error) {
        console.error(error);
      }
    }

    incoming();
    const timer = setInterval(incoming, 25000);
    return () => clearInterval(timer);
  }, [fetchRides]);

  // Draw the route of the ride being viewed
  useEffect(() => {

    if (!focusRide) {
      setRouteLine([]);
      return;
    }

    let cancelled = false;
    const a = focusRide.pickup_coords;
    const b = focusRide.drop_coords;

    // Straight line first, real road route when it arrives
    setRouteLine([[a.lat, a.lng], [b.lat, b.lng]]);

    fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`)
      .then(response => response.json())
      .then(data => {
        if (cancelled || data.code !== "Ok" || !data.routes?.length) return;
        setRouteLine(data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]));
      })
      .catch(() => {});

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);

  async function runRideAction(url, method, fallback) {

    setBusy(true);
    setRideError("");

    try {

      const response = await fetch(url, { method });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(errorText(data, fallback));
      }

      await fetchRides();
      return true;

    } catch (error) {

      setRideError(error.message);
      return false;

    } finally {
      setBusy(false);
    }
  }

  async function acceptRide(rideId) {
    const ok = await runRideAction(`${API}/rides/${rideId}/accept`, "POST", "Couldn't accept the ride");

    // Show the booked route on the map
    if (ok) {
      setTimeout(() => {
        document.getElementById("live-map")?.scrollIntoView({ behavior: "smooth" });
      }, 300);
    }
  }

  function declineRide(rideId) {
    return runRideAction(`${API}/rides/${rideId}/status?status=DECLINED`, "PATCH", "Couldn't decline the ride");
  }

  function changeStatus(rideId, status) {
    return runRideAction(`${API}/rides/${rideId}/status?status=${status}`, "PATCH", "Couldn't update the ride");
  }

  // Previous / next request (wraps around)
  function showRequest(step) {
    if (!pendingCount) return;
    setRequestIndex((safeIndex + step + pendingCount) % pendingCount);
  }

  const areas = city?.areas || [];
  const drivers = city?.drivers || [];

  const placeLocations = [
    ...areas.map(area => ({ name: area.name, lat: area.lat, lng: area.lng })),
    ...rides
      .filter(ride => ["REQUESTED", "ACCEPTED", "IN_PROGRESS"].includes(ride.status))
      .flatMap(ride => [
        { name: ride.pickup, ...ride.pickup_coords },
        { name: ride.drop, ...ride.drop_coords }
      ])
  ].filter(location => Number.isFinite(location.lat) && Number.isFinite(location.lng));
  const placeLocationKey = placeLocations
    .map(location => `${location.lat.toFixed(3)},${location.lng.toFixed(3)}`)
    .join("|");

  useEffect(() => {
    if (!placeLocations.length) return;
    let cancelled = false;

    async function resolvePlaces() {
      const resolved = {};
      await Promise.all([...new Map(
        placeLocations.map(location => [
          `moveai-photon-place-${location.lat.toFixed(3)}-${location.lng.toFixed(3)}`,
          location
        ])
      )].map(async ([cacheKey, location]) => {
        let place;
        try {
          place = sessionStorage.getItem(cacheKey);
          if (!place) {
            const response = await fetch(
              `https://photon.komoot.io/reverse?lat=${location.lat}&lon=${location.lng}`
            );
            if (!response.ok) return;
            const data = await response.json();
            const properties = data.features?.[0]?.properties;
            place = properties?.name
              || properties?.neighbourhood
              || properties?.suburb
              || properties?.district
              || properties?.city_district
              || properties?.city;
            if (place) sessionStorage.setItem(cacheKey, place);
          }
          if (place) {
            resolved[cacheKey] = place;
            if (location.name) resolved[location.name] = place;
          }
        } catch (error) {
          console.warn("Could not resolve a map location name", error);
        }
      }));
      if (!cancelled) setPlaceNames(old => ({ ...old, ...resolved }));
    }

    resolvePlaces();
    return () => { cancelled = true; };
  // placeLocationKey captures the coordinates without re-running on each rides refresh.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeLocationKey]);

  function placeName(name, coords) {
    if (!name) return "Ludhiana";
    const matched = name.match(/(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    const lat = coords?.lat ?? (matched ? Number(matched[1]) : null);
    const lng = coords?.lng ?? (matched ? Number(matched[2]) : null);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const cacheKey = `moveai-photon-place-${lat.toFixed(3)}-${lng.toFixed(3)}`;
      return placeNames[cacheKey] || placeNames[name] || "Ludhiana";
    }
    return placeNames[name] || name;
  }

  const areaNameByZone = Object.fromEntries(areas.map(area => [area.zone_id, area.name]));

  const recentRides = rides
    .filter(r => ["COMPLETED", "DECLINED", "CANCELLED"].includes(r.status))
    .reverse()
    .slice(0, 5);

  return (

    <div className="app" id="top">

      {/* TOP NAVIGATION */}

      <header className="nav">
        <div className="nav-inner">

          <a className="logo" href="#top">MoveAI</a>

          <nav className="nav-links" aria-label="Sections">
            <a href="#overview">Overview</a>
            <a href="#ride-requests">Ride requests</a>
            <a href="#live-map">Live map</a>
            <a href="#ai-insights">AI insights</a>
            <button type="button" onClick={() => setChatOpen(true)}>Assistant</button>
          </nav>

          <div className="nav-actions">
            <span className={`status ${connected ? "on" : "off"}`}>
              <i />
              {connected ? "Live" : "Offline"}
            </span>

            <button
              className="icon-btn"
              onClick={() => refreshDashboard(false)}
              disabled={loading}
              title="Refresh dashboard"
              aria-label="Refresh dashboard"
            >
              <RefreshCw size={18} className={loading ? "spin" : ""} />
            </button>
          </div>

        </div>
      </header>

      <main className="page">

        {city && !connected && (
          <div className="banner" role="status">
            Connection lost. Showing the last data we received.
          </div>
        )}

        <section id="overview" className="hero">

          <div className="hero-text">
            <h1>Drive where the demand is</h1>
            <p>
              Live ride requests, city demand and AI recommendations,
              all in one place for drivers.
            </p>

            <div className="hero-actions">
              <a className="btn" href="#ride-requests">See ride requests</a>
              <a className="btn soft" href="#live-map">Open live map</a>
            </div>
          </div>

          <img
            className="hero-image"
            src={heroImage}
            alt="A traveller with a suitcase walking towards a waiting car at sunset"
          />

        </section>

        {!city ? (

          <div className="empty">
            <h2>
              {loading ? "Connecting to MoveAI…" : "Can't reach the backend"}
            </h2>

            {!loading && (
              <>
                <p>
                  Start the API from the backend folder
                  with <code>python -m uvicorn main:app --reload</code>, then try again.
                </p>
                <button
                  className="btn see-prices"
                  onClick={() => refreshDashboard(false)}
                >
                  Try again
                </button>
              </>
            )}
          </div>

        ) : (

          <>

            {/* STATISTICS */}

            <section className="stats" aria-label="City statistics">

              <div className="stat">
                <span className="stat-label">Available drivers</span>
                <strong className="stat-value">{city.active_drivers}</strong>
                <span className="stat-note">of {city.total_drivers} drivers</span>
              </div>

              <div className="stat">
                <span className="stat-label">Ride requests</span>
                <strong className="stat-value">{city.ride_requests}</strong>
                <span className="stat-note">Generated so far</span>
              </div>

              <div className="stat">
                <span className="stat-label">Completed rides</span>
                <strong className="stat-value">{city.completed_rides}</strong>
                <span className="stat-note">Finished trips</span>
              </div>

              <div className="stat">
                <span className="stat-label">Average wait</span>
                <strong className="stat-value">
                  {city.average_wait}
                  <small> min</small>
                </strong>
                <span className="stat-note">Estimated for riders</span>
              </div>

            </section>

            {/* RIDE REQUESTS FROM CUSTOMERS */}

            <section id="ride-requests" className="section">

              <div className="section-head">
                <h2>Ride requests</h2>
                <p>
                  Customers near you are asking for a ride.
                  Accept a request to start the trip, or decline to skip it.
                </p>
              </div>

              {rideError && (
                <p className="form-error req-error" role="alert">{rideError}</p>
              )}

              <div className={`requests ${activeRide ? "single" : ""}`}>

                <div className="requests-main">

                  {/* CURRENT TRIP (accepted) */}

                  {activeRide && (

                    <div className="ride-card">

                      <div className="ride-card-top">
                        <span className="label">Current trip</span>
                        <Pill level={activeRide.status} />
                      </div>

                      <RideSummary ride={activeRide} placeName={placeName} />

                      <div className="ride-actions">

                        {activeRide.status === "ACCEPTED" && (
                          <button
                            className="btn light"
                            disabled={busy}
                            onClick={() => changeStatus(activeRide.ride_id, "IN_PROGRESS")}
                          >
                            Start trip
                          </button>
                        )}

                        {activeRide.status === "IN_PROGRESS" && (
                          <button
                            className="btn light"
                            disabled={busy}
                            onClick={() => changeStatus(activeRide.ride_id, "COMPLETED")}
                          >
                            Complete trip
                          </button>
                        )}

                        {activeRide.status === "ACCEPTED" && (
                          <button
                            className="btn ghost"
                            disabled={busy}
                            onClick={() => changeStatus(activeRide.ride_id, "CANCELLED")}
                          >
                            Cancel trip
                          </button>
                        )}

                        <a className="map-link" href="#live-map">View route on map</a>

                      </div>

                    </div>

                  )}

                  {/* NEW REQUEST */}

                  {!activeRide && currentRequest && (

                    <>

                      <div className="ride-card">

                        <div className="ride-card-top">
                          <span className="label">
                            New request · {safeIndex + 1} of {pendingCount}
                          </span>

                          {currentRequest.surge_multiplier > 1 && (
                            <span className="surge-tag">
                              {currentRequest.surge_multiplier}× surge
                            </span>
                          )}
                        </div>

                    <RideSummary ride={currentRequest} placeName={placeName} />

                        <div className="ride-actions">

                          <button
                            className="btn light"
                            disabled={busy}
                            onClick={() => acceptRide(currentRequest.ride_id)}
                          >
                            <Check size={18} /> Accept
                          </button>

                          <button
                            className="btn ghost"
                            disabled={busy}
                            onClick={() => declineRide(currentRequest.ride_id)}
                          >
                            <X size={18} /> Decline
                          </button>

                          <a className="map-link" href="#live-map">View route on map</a>

                        </div>

                      </div>

                      <div className="req-nav">

                        <button
                          type="button"
                          className="btn soft"
                          disabled={pendingCount < 2}
                          onClick={() => showRequest(-1)}
                        >
                          <ChevronLeft size={18} /> Previous
                        </button>

                        <span>{safeIndex + 1} / {pendingCount}</span>

                        <button
                          type="button"
                          className="btn soft"
                          disabled={pendingCount < 2}
                          onClick={() => showRequest(1)}
                        >
                          Next <ChevronRight size={18} />
                        </button>

                      </div>

                    </>

                  )}

                  {!activeRide && !currentRequest && (
                    <div className="ride-placeholder">
                      <h3>No incoming requests</h3>
                      <p>New customer requests will appear here when available.</p>
                    </div>
                  )}

                </div>

              </div>

            </section>

            {/* RECENT RIDES */}

            {recentRides.length > 0 && (

              <section className="section">

                <div className="section-head">
                  <h2>Trip history</h2>
                  <p>Rides you completed, declined or cancelled.</p>
                </div>

                <div className="alert-list">

                  {recentRides.map(ride => (

                    <div className="alert-row" key={ride.ride_id}>

                      <div>
                        <strong>{placeName(ride.pickup, ride.pickup_coords)} to {placeName(ride.drop, ride.drop_coords)}</strong>
                        <p>
                          {ride.customer ? `${ride.customer} · ` : ""}
                          {ride.ride_type || "Ride"}
                          {" · "}
                          {new Date(ride.created_at).toLocaleTimeString()}
                        </p>
                      </div>

                      <div className="ride-right">
                        {ride.fare != null && (
                          <strong>{money(ride.fare)}</strong>
                        )}
                        <Pill level={ride.status} />
                      </div>

                    </div>

                  ))}

                </div>

              </section>

            )}

            {/* MAP + DEMAND */}

            <section id="live-map" className="split">

              <aside className="side">

                <div className="rec">
                  <span className="label">Recommended area</span>

                  <h2 className="rec-area">
                    {matching?.best_area ? placeName(matching.best_area) : "Calculating…"}
                  </h2>

                  <p>
                    {matching
                      ? "Highest demand for the drivers available right now."
                      : "Analysing city data…"}
                  </p>

                  <button
                    className="btn"
                    onClick={() => refreshDashboard(false)}
                    disabled={loading}
                  >
                    <RefreshCw size={16} className={loading ? "spin" : ""} />
                    Refresh analysis
                  </button>
                </div>

              </aside>

              <div className="map-wrap">

                <MapContainer
                  center={[30.895, 75.84]}
                  zoom={13}
                  scrollWheelZoom={true}
                  style={{ height: "100%", width: "100%" }}
                >

                  <TileLayer
                    attribution='&copy; OpenStreetMap contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />

                  <FocusMap ride={focusRide} />

                  {areas.map(area => (
                    <Circle
                      key={area.name}
                      center={[area.lat, area.lng]}
                      radius={650}
                      pathOptions={{
                        color: "#8a8a8a",
                        weight: 1,
                        dashArray: "4 4",
                        fillColor: "#ffffff",
                        fillOpacity: 0.05
                      }}
                    >
                      <Tooltip sticky>
                        {placeName(area.name)}: {area.demand}% demand
                      </Tooltip>
                    </Circle>
                  ))}

                  {routeLine.length > 1 && (
                    <Polyline
                      positions={routeLine}
                      pathOptions={
                        activeRide
                          ? { color: "#2d8cff", weight: 6, opacity: 1, lineCap: "round", lineJoin: "round" }
                          : { color: "#9a9a9a", weight: 4, opacity: 0.9, dashArray: "8 8" }
                      }
                    />
                  )}

                  {focusRide && (
                    <Marker position={[focusRide.pickup_coords.lat, focusRide.pickup_coords.lng]} icon={pickupIcon}>
                      <Tooltip direction="top" offset={[0, -10]} permanent>Pickup</Tooltip>
                    </Marker>
                  )}

                  {focusRide && (
                    <Marker position={[focusRide.drop_coords.lat, focusRide.drop_coords.lng]} icon={dropIcon}>
                      <Tooltip direction="top" offset={[0, -10]} permanent>Drop</Tooltip>
                    </Marker>
                  )}

                  {drivers.map(driver => (

                    <Marker
                      key={driver.id}
                      position={[driver.lat, driver.lng]}
                      icon={L.divIcon({ className: "vehicle-marker", html: `<span>${driver.vehicle === "bike" ? "🏍️" : "🚗"}</span>`, iconSize: [32, 32], iconAnchor: [16, 16] })}
                    >

                      <Popup>
                        <strong>{driver.id}</strong>
                        <br />
                        {placeName(areaNameByZone[driver.zone])}
                        <br />
                        {driver.status === "available" ? "Available" : "On ride"}
                      </Popup>

                    </Marker>

                  ))}

                </MapContainer>

                <div className="map-legend">
                  <span>🚗 Car</span>
                  <span>🏍️ Bike</span>
                  <span className="count">{drivers.length} drivers</span>
                </div>

              </div>

            </section>

            {/* AI INSIGHTS */}

            <section id="ai-insights" className="section">

              <div className="section-head">
                <h2>AI insights</h2>
                <p>Demand forecasts and driver recommendations from live locations.</p>
              </div>

              <div className="agent-grid">

                {/* DEMAND AGENT */}

                <article className="agent">
                  <div className="agent-icon"><TrendingUp size={20} /></div>

                  <h3>Demand predictor</h3>
                  <p className="agent-desc">15-minute demand forecast</p>

                  <div className="agent-result">
                    <span>Top predicted area</span>
                    <strong>{demand?.top_area ? placeName(demand.top_area) : "Calculating…"}</strong>
                  </div>

                  {demand?.predictions?.slice(0, 3).map(item => (
                    <div className="row" key={item.area}>
                      <span>{placeName(item.area)}</span>
                      <strong>{item.predicted_15min_demand}</strong>
                    </div>
                  ))}
                </article>

              </div>

            </section>

          </>

        )}

      </main>

      <footer className="footer">
        <span>MoveAI © 2026</span>
        {city && (
          <span>
            Last updated {new Date(city.last_updated).toLocaleTimeString()}
          </span>
        )}
      </footer>

      {/* FLOATING DRIVER ASSISTANT */}

      {chatOpen && (

        <div
          className="chat-widget"
          role="dialog"
          aria-label="MoveAI driver assistant"
        >

          <div className="chat-header">
            <div>
              <strong>MoveAI assistant</strong>
              <span><i /> Online</span>
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setChatOpen(false)}
              aria-label="Close assistant"
            >
              <X size={18} />
            </button>
          </div>

          <div className="chat-messages" ref={chatRef}>

            {messages.map((message, index) => (

              <div
                key={index}
                className={`bubble ${message.role}`}
              >
                {message.text}
              </div>

            ))}

            {chatLoading && (
              <div className="bubble assistant typing" aria-label="MoveAI is thinking">
                <i /><i /><i />
              </div>
            )}

          </div>

          <div className="chips">
            {SUGGESTIONS.map(text => (
              <button
                key={text}
                type="button"
                className="chip"
                disabled={chatLoading}
                onClick={() => submitQuestion(text)}
              >
                {text}
              </button>
            ))}
          </div>

          <form className="chat-form" onSubmit={sendMessage}>

            <input
              ref={inputRef}
              value={question}
              onChange={e => setQuestion(e.target.value)}
              placeholder="Ask: Where should I drive right now?"
              disabled={chatLoading}
              aria-label="Message to the driver assistant"
            />

            <button
              type="submit"
              disabled={chatLoading || !question.trim()}
              aria-label="Send message"
            >
              <ArrowUp size={20} />
            </button>

          </form>

        </div>

      )}

      <button
        type="button"
        className="chat-launcher"
        onClick={() => setChatOpen(open => !open)}
        aria-label={chatOpen ? "Close assistant" : "Open assistant"}
        aria-expanded={chatOpen}
      >
        {chatOpen ? <X size={26} /> : <MessageCircle size={26} />}
      </button>

    </div>
  );
}

export default App;
