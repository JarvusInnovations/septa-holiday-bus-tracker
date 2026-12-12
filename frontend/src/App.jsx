import { useCallback, useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import SnowfallOverlay from './SnowfallOverlay';
import StringLights from './StringLights';
import VillageEave from './VillageEave';
import { addBulbImages, bulbColorExpression, bulbImageExpression, twinkleExpression, GLOW_OFFSET } from './stopLights';
import Sidebar from './Sidebar';
import ComingSoon from './ComingSoon';
import Welcome from './Welcome';
import StatusBanner from './StatusBanner';
import useMapData from './useMapData';
import { busPopupContent, stopPopupContent } from './popups';
import { MapCard } from './mapCard';
import { addHopLayers, hopVehicle } from './busHop';
import { addTagLayer, ensureTagImages, tagWidthPx } from './tags';
import { spreadZoom, markerBox } from './spreadZoom';
import { dinoPal } from './dinoPal';
import useGame from './game/useGame';
import GameLayer from './game/GameLayer';
import SpotterPanel from './game/SpotterPanel';
import Rules from './game/Rules';
import { withSpotterMarks, addSpotterBadgeLayer } from './game/mapMarks';
import { spotterCardLines } from './game/cardMarks';
import './App.css';

const PHILADELPHIA_CENTER = [-75.1652, 39.9526];
const MAP_DATA_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/map-data';

const isTestMode = new URLSearchParams(window.location.search).get('test') === 'true';
const apiUrl = isTestMode ? `${MAP_DATA_API_URL}?test=true` : MAP_DATA_API_URL;

const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] };

const HOLIDAY_EMOJIS = ['🎅', '🎄', '🎁', '✨', '☃︎', '❄️', '🦌', '☃️', '🎀', '🕯️', '🎅🏼', '🤶'];


const WELCOME_STORAGE_KEY = 'festibus-welcome-seen';

// The game's rules and privacy page has its own address, so it can be linked
const RULES_HASH = '#rules';

// Parked vehicles are drawn a little fainter than ones in service, and ones
// that have stopped reporting fainter still
const VEHICLE_OPACITY = [
  'match',
  ['get', 'status'],
  'in_service', 1,
  'parked', 0.85,
  0.55,
];

// Room for the banner along the top and the map controls on the right
const FIT_PADDING = { top: 110, bottom: 50, left: 50, right: 70 };

const FOCUS_ZOOM = 14;

// How far from a tap, in pixels, a vehicle or stop still counts as tapped
const TAP_SLOP = 18;

function getRandomEmojis() {
  const shuffled = [...HOLIDAY_EMOJIS].sort(() => Math.random() - 0.5);
  return [shuffled[0], shuffled[1]];
}

// Storage can be unavailable (some private browsing modes); the welcome
// card just shows again next time if so
function hasSeenWelcome() {
  try {
    return Boolean(localStorage.getItem(WELCOME_STORAGE_KEY));
  } catch {
    return false;
  }
}

function markWelcomeSeen() {
  try {
    localStorage.setItem(WELCOME_STORAGE_KEY, 'true');
  } catch {
    // Nothing to do
  }
}

function App() {
  const [emojis] = useState(() => getRandomEmojis());
  const { data, failures } = useMapData(apiUrl);

  // The map, once its style has loaded and our layers are in place
  const [map, setMap] = useState(null);
  const mapContainer = useRef(null);
  const dataRef = useRef(null);
  const hasInitialFit = useRef(false);
  // The open info card (vehicle or stop). A vehicle card follows its vehicle
  const busPopupRef = useRef(null);

  const comingSoon = Boolean(data?.comingSoon);

  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Festibus Spotter, the photo game. Never shown in test mode.
  const game = useGame(!isTestMode, data?.vehicles ?? []);
  const [startOpen, setStartOpen] = useState(false);
  const [cardVehicleId, setCardVehicleId] = useState(null);
  const [rulesOpen, setRulesOpen] = useState(() => window.location.hash === RULES_HASH);
  useEffect(() => {
    const onHashChange = () => setRulesOpen(window.location.hash === RULES_HASH);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const showRules = useCallback(() => {
    window.location.hash = RULES_HASH;
  }, []);
  const closeRules = useCallback(() => {
    // Back to the page without the #rules, without a jump or a reload
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setRulesOpen(false);
  }, []);
  const openStart = useCallback(() => {
    setSidebarOpen(false);
    setStartOpen(true);
  }, []);
  const closeStart = useCallback(() => setStartOpen(false), []);
  const openCard = useCallback((vehicleId) => {
    setSidebarOpen(false);
    setCardVehicleId(vehicleId);
  }, []);
  const closeCard = useCallback(() => setCardVehicleId(null), []);

  // Tapping the title shakes the roof and knocks the snow off
  const [shaking, setShaking] = useState(false);
  const [shakeCount, setShakeCount] = useState(0);
  const shakeRoof = useCallback(() => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    setShakeCount((n) => n + 1);
  }, []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  // First-time visitors get a welcome card, with the about video, once the
  // fleet is live. A coming-soon visit doesn't count as having seen it.
  const [welcomeSeen, setWelcomeSeen] = useState(hasSeenWelcome);
  const showWelcome = data != null && !comingSoon && !isTestMode && !welcomeSeen;

  const closeWelcome = useCallback(() => {
    setWelcomeSeen(true);
    markWelcomeSeen();
  }, []);

  const showVehicles = useCallback(() => {
    closeWelcome();
    setSidebarOpen(true);
  }, [closeWelcome]);

  /**
   * The zoom to show a vehicle at so its marker and tag stand clear of close
   * neighbors (the buses on display at LOVE Park), or null if none is close.
   * Never less than baseZoom.
   */
  const spreadZoomFor = useCallback((mapInstance, busId, baseZoom) => {
    const features = dataRef.current?.buses.features ?? [];
    const boxOf = (f) => markerBox(f.properties.tagText ? tagWidthPx(f.properties.tagText) : null);
    const selected = features.find((f) => f.properties.busId === busId);
    if (!selected) return null;
    return spreadZoom({
      selected: { coordinates: selected.geometry.coordinates, box: boxOf(selected) },
      others: features
        .filter((f) => f !== selected)
        .map((f) => ({ coordinates: f.geometry.coordinates, box: boxOf(f) })),
      baseZoom,
      maxZoom: mapInstance.getMaxZoom(),
    });
  }, []);

  // Festibus Spotter's marks, read by the map card when it is built: what the
  // rider holds of each vehicle (only once they have started and can see the game)
  const spotterRef = useRef(null);
  const cardContent = useCallback((vehicle) => {
    const content = busPopupContent(vehicle, isTestMode);
    const spotter = spotterRef.current;
    const held = spotter?.holdings?.get(vehicle.id);
    if (held) {
      const entry = held.road ?? held.display;
      content.append(
        spotterCardLines({
          held,
          thumbUrl: spotter.thumbs.get(entry.id),
          stampLabel: spotter.stampLabel,
          vehicle,
          onOpenCard: spotter.openCard,
        })
      );
    }
    return content;
  }, []);

  const showBusPopup = useCallback((mapInstance, busId) => {
    const current = dataRef.current;
    const feature = current?.buses.features.find((f) => f.properties.busId === busId);
    const vehicle = current?.vehicles.find((v) => v.id === busId);
    if (!feature || !vehicle) return null;

    busPopupRef.current?.popup.remove();
    const popup = new MapCard({ offsetY: -44 })
      .setLngLat(feature.geometry.coordinates)
      .setDOMContent(cardContent(vehicle))
      .setExtra(dinoPal(vehicle))
      .addTo(mapInstance);
    popup.on('close', () => {
      if (busPopupRef.current?.popup === popup) busPopupRef.current = null;
    });
    busPopupRef.current = { busId, popup };
    return feature;
  }, [cardContent]);

  // Create the map
  useEffect(() => {
    const mapInstance = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://api.maptiler.com/maps/dataviz-dark/style.json?key=f2WqYl7JJ1HgexDxO177',
      center: PHILADELPHIA_CENTER,
      zoom: 11,
    });

    mapInstance.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapInstance.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: {
          enableHighAccuracy: true,
        },
        trackUserLocation: true,
        showAccuracyCircle: true,
        showUserLocation: true,
      }),
      'top-right'
    );

    let lightsInterval = null;
    let removed = false;

    mapInstance.on('load', async () => {
      mapInstance.addSource('routes', { type: 'geojson', data: EMPTY_GEOJSON });
      mapInstance.addSource('buses', { type: 'geojson', data: EMPTY_GEOJSON });

      // Route the vehicle is on now
      mapInstance.addLayer({
        id: 'route-lines',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'type'], 'route'], ['!=', ['get', 'nextTrip'], true]],
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 4,
          'line-opacity': 0.6,
        },
      });

      // Start of the trip it runs next, drawn dashed
      mapInstance.addLayer({
        id: 'route-lines-next',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'type'], 'route'], ['==', ['get', 'nextTrip'], true]],
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 3,
          'line-opacity': 0.5,
          'line-dasharray': [2, 2],
        },
      });

      addBulbImages(mapInstance);

      // Glow behind each bulb, lighting up the map around it
      mapInstance.addLayer({
        id: 'route-stops-glow',
        type: 'circle',
        source: 'routes',
        filter: ['==', ['get', 'type'], 'stop'],
        minzoom: 8,
        paint: {
          // Scale with zoom so the lights read zoomed out without blobbing together
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 3, 10, 6, 13, 14],
          'circle-color': bulbColorExpression,
          'circle-blur': 1,
          'circle-opacity': twinkleExpression(0, 0.15, 0.55),
          'circle-translate': ['interpolate', ['linear'], ['zoom'], 8, ['literal', [0, 3]], 13, ['literal', GLOW_OFFSET]],
        },
      });

      // Stop markers as Christmas bulbs hanging from each stop
      mapInstance.addLayer({
        id: 'route-stops',
        type: 'symbol',
        source: 'routes',
        filter: ['==', ['get', 'type'], 'stop'],
        minzoom: 8,
        layout: {
          'icon-image': bulbImageExpression,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.35, 10, 0.6, 13, 1],
          'icon-anchor': 'top',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': twinkleExpression(0, 0.55, 1),
        },
      });

      // Twinkle: a different third of the bulbs dims on each tick
      let tick = 0;
      lightsInterval = setInterval(() => {
        tick = (tick + 1) % 3;
        mapInstance.setPaintProperty('route-stops', 'icon-opacity', twinkleExpression(tick, 0.55, 1));
        mapInstance.setPaintProperty('route-stops-glow', 'circle-opacity', twinkleExpression(tick, 0.15, 0.55));
      }, 700);

      // Vehicle markers: bus and trolley icons as SDF for dynamic coloring
      try {
        const [busImage, trolleyImage] = await Promise.all([
          mapInstance.loadImage('/bus-icon.sdf.png'),
          mapInstance.loadImage('/trolley-icon.sdf.png'),
        ]);
        if (removed) return;

        mapInstance.addImage('bus-icon', busImage.data, { sdf: true });
        mapInstance.addImage('trolley-icon', trolleyImage.data, { sdf: true });

        mapInstance.addLayer({
          id: 'bus-markers',
          type: 'symbol',
          source: 'buses',
          layout: {
            'icon-image': [
              'match',
              ['get', 'vehicleType'],
              'trolley', 'trolley-icon',
              'bus-icon',
            ],
            'icon-size': 0.25,
            'icon-anchor': 'bottom',
            'icon-allow-overlap': true,
            // Vehicles in service draw on top of parked ones
            'symbol-sort-key': ['case', ['==', ['get', 'status'], 'in_service'], 1, 0],
          },
          paint: {
            'icon-color': ['get', 'color'],
            'icon-opacity': VEHICLE_OPACITY,
          },
        });
      } catch (e) {
        if (removed) return;
        // Without the icons, plain dots still show where everything is
        console.error('Error loading vehicle icons, falling back to dots:', e);
        mapInstance.addLayer({
          id: 'bus-markers',
          type: 'circle',
          source: 'buses',
          paint: {
            'circle-radius': 9,
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
            'circle-opacity': VEHICLE_OPACITY,
            'circle-stroke-opacity': VEHICLE_OPACITY,
          },
        });
      }

      if (removed) return;
      addTagLayer(mapInstance, VEHICLE_OPACITY);
      addSpotterBadgeLayer(mapInstance, VEHICLE_OPACITY);
      addHopLayers(mapInstance);

      // One tap handler for everything tappable. Fingers are wider than the
      // icons, so look around the tap point and take the nearest thing,
      // preferring vehicles over the stops along their routes.
      mapInstance.on('click', (e) => {
        const { x, y } = e.point;
        const area = [
          [x - TAP_SLOP, y - TAP_SLOP],
          [x + TAP_SLOP, y + TAP_SLOP],
        ];
        const nearest = (features) => {
          let best = null;
          let bestDist = Infinity;
          for (const f of features) {
            const p = mapInstance.project(f.geometry.coordinates);
            const d = Math.hypot(p.x - x, p.y - y);
            if (d < bestDist) {
              best = f;
              bestDist = d;
            }
          }
          return best;
        };

        const vehicle = nearest(mapInstance.queryRenderedFeatures(area, { layers: ['bus-markers', 'bus-tags'] }));
        // Any tap on the map closes the card that's open, like a popup would
        busPopupRef.current?.popup.remove();
        if (vehicle) {
          const busId = vehicle.properties.busId;
          const feature = showBusPopup(mapInstance, busId);
          // In a pile of vehicles (the buses on display), zoom in until this one stands clear
          const spread = feature && spreadZoomFor(mapInstance, busId, mapInstance.getZoom());
          if (spread != null && spread > mapInstance.getZoom() + 0.01) {
            mapInstance.once('moveend', () => hopVehicle(mapInstance, busId));
            mapInstance.easeTo({ center: feature.geometry.coordinates, zoom: spread });
          } else {
            hopVehicle(mapInstance, busId);
          }
          return;
        }

        // Stop details are read from the latest data rather than the
        // rendered feature, which doesn't carry empty values faithfully
        const clicked = nearest(mapInstance.queryRenderedFeatures(area, { layers: ['route-stops'] }));
        if (!clicked) return;
        const stop = dataRef.current?.routes.features.find(
          (f) =>
            f.properties.type === 'stop' &&
            f.properties.busId === clicked.properties.busId &&
            f.properties.stopId === String(clicked.properties.stopId) &&
            f.properties.stopSequence === clicked.properties.stopSequence
        );
        if (!stop) return;

        const card = new MapCard({ offsetY: -8 })
          .setLngLat(stop.geometry.coordinates)
          .setDOMContent(stopPopupContent(stop.properties))
          .addTo(mapInstance);
        // Stop cards don't move, so they're held only so the next tap closes them
        card.on('close', () => {
          if (busPopupRef.current?.popup === card) busPopupRef.current = null;
        });
        busPopupRef.current = { busId: null, popup: card };
      });

      for (const layer of ['route-stops', 'bus-markers', 'bus-tags']) {
        mapInstance.on('mouseenter', layer, () => {
          mapInstance.getCanvas().style.cursor = 'pointer';
        });
        mapInstance.on('mouseleave', layer, () => {
          mapInstance.getCanvas().style.cursor = '';
        });
      }

      setMap(mapInstance);
    });

    return () => {
      removed = true;
      clearInterval(lightsInterval);
      busPopupRef.current = null;
      setMap(null);
      mapInstance.remove();
    };
  }, [showBusPopup, spreadZoomFor]);

  // Push new data onto the map, with the rider's marks
  const spotterHoldings = game.visible && game.started ? game.holdings : null;
  const spotterThumbs = game.thumbs;
  const stampLabel = game.game?.settings?.displayStampLabel ?? 'Stamp';
  const spotterTesting = game.visible ? game.testing : null;
  useEffect(() => {
    // Everything that reads vehicle positions (cards, the spread zoom) sees a tester's moved vehicle too
    dataRef.current = data && {
      ...data,
      buses: withSpotterMarks(data.buses, spotterHoldings, spotterTesting, data.vehicles),
    };
    spotterRef.current = { holdings: spotterHoldings, thumbs: spotterThumbs, stampLabel, openCard };
    if (!map || !data) return;

    map.getSource('routes').setData(data.routes);
    map.getSource('buses').setData(dataRef.current.buses);
    ensureTagImages(map, data.vehicles);

    // Keep an open vehicle popup with its vehicle
    const open = busPopupRef.current;
    if (open?.busId) {
      const feature = dataRef.current.buses.features.find((f) => f.properties.busId === open.busId);
      const vehicle = data.vehicles.find((v) => v.id === open.busId);
      if (feature && vehicle) {
        open.popup.setLngLat(feature.geometry.coordinates);
        open.popup.setDOMContent(cardContent(vehicle));
      } else {
        open.popup.remove();
      }
    }

    // Auto-fit to all vehicles and their routes the first time there are any
    if (!hasInitialFit.current && data.buses.features.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      for (const feature of data.buses.features) {
        bounds.extend(feature.geometry.coordinates);
      }
      for (const feature of data.routes.features) {
        if (feature.geometry.type === 'LineString') {
          for (const coord of feature.geometry.coordinates) {
            bounds.extend(coord);
          }
        } else if (feature.geometry.type === 'Point') {
          bounds.extend(feature.geometry.coordinates);
        }
      }
      map.fitBounds(bounds, { padding: FIT_PADDING, maxZoom: FOCUS_ZOOM });
      hasInitialFit.current = true;
    }
  }, [map, data, spotterHoldings, spotterTesting, spotterThumbs, stampLabel, openCard, cardContent]);

  // Jump to a vehicle picked from the sidebar
  const focusVehicle = useCallback(
    (busId) => {
      if (!map) return;
      const feature = showBusPopup(map, busId);
      if (!feature) return;

      setSidebarOpen(false);
      map.once('moveend', () => hopVehicle(map, busId));
      // Close neighbors (the buses on display) get a zoom that spreads them apart
      const baseZoom = Math.max(map.getZoom(), FOCUS_ZOOM);
      map.flyTo({
        center: feature.geometry.coordinates,
        zoom: spreadZoomFor(map, busId, baseZoom) ?? baseZoom,
      });
    },
    [map, showBusPopup, spreadZoomFor]
  );

  return (
    <div className="app-container">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={closeSidebar}
        comingSoon={comingSoon}
        vehicles={data?.vehicles ?? []}
        video={data?.video ?? null}
        onSelectVehicle={focusVehicle}
        gamePanel={<SpotterPanel game={game} onStart={openStart} onShowRules={showRules} />}
        holdings={game.visible && game.started ? game.holdings : null}
        thumbs={game.thumbs}
        stampLabel={game.game?.settings?.displayStampLabel}
        onOpenCard={openCard}
      />
      <SnowfallOverlay map={map} />
      <header
        className={shaking ? 'title-bar roof-shake' : 'title-bar'}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) setShaking(false);
        }}
      >
        <button
          className="sidebar-toggle-btn"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open information sidebar"
        >
          i
        </button>
        <button type="button" className="title-text" onClick={shakeRoof}>
          {emojis[0]} Festibus Tracker {emojis[1]}
        </button>
        <div className="title-bar-spacer" />
        <VillageEave shake={shakeCount} />
        <StringLights />
      </header>
      <div className="map-wrapper">
        <div ref={mapContainer} className="map-container" />
        <StatusBanner data={data} failures={failures} isTestMode={isTestMode} />
        {comingSoon && <ComingSoon video={data.video} />}
        {!comingSoon && (
          <GameLayer
            game={game}
            vehicles={data?.vehicles ?? []}
            startOpen={startOpen}
            onOpenStart={openStart}
            onCloseStart={closeStart}
            cardVehicleId={cardVehicleId}
            onOpenCard={openCard}
            onCloseCard={closeCard}
            onShowRules={showRules}
            onShowCollection={() => setSidebarOpen(true)}
            onShowOnMap={focusVehicle}
          />
        )}
        {showWelcome && (
          <Welcome
            vehicles={data.vehicles}
            video={data.video}
            onClose={closeWelcome}
            onShowVehicles={showVehicles}
          />
        )}
      </div>
      {rulesOpen && <Rules settings={game.game?.settings} onClose={closeRules} />}
    </div>
  );
}

export default App;
