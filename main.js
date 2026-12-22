import landformLayers, {GROUPS, ICONS, registerLandformIcons, kind, colorByKind,} from "./contours/contours.js";


window.map = null;
let mapStyle = "Forest"; // default map style
let terrainControl = null;
const MAP_STATE_KEY = "osomap-map-state";

const FIELDS = 'input, textarea, select, [contenteditable="true"]';

const resetX = () => {
  window.scrollTo({ left: 0, top: window.scrollY, behavior: 'instant' });
  document.documentElement.scrollLeft = document.body.scrollLeft = 0;

  if (window.visualViewport?.offsetLeft) {
    const meta = document.querySelector('meta[name="viewport"]');
    const content = meta?.content;
    if (content) {
      meta.content = `${content}, maximum-scale=1`;
      requestAnimationFrame(() => (meta.content = content));
    }
  }
};

document.addEventListener('focusout', ({ target }) => {
  if (!target.matches(FIELDS)) return;
  requestAnimationFrame(() => {
    if (document.activeElement?.matches(FIELDS)) return;
    resetX();
    setTimeout(resetX, 250);
  });
});



const colormap = {
    "0": "#FF000000",
    "1": "#FFFFFF",
    "98": "#BEF4B6",
    "99": "#BEF4B6",
    "100": "#31AA47",
};

// Make values 1–97 white
for (let i = 1; i <= 97; i++) {
    colormap[i] = "#FFFFFF";
}


const tileUrl =
    "https://home.matthewinman.uk/cog/tiles/WebMercatorQuad/{z}/{x}/{y}.png?" +
    new URLSearchParams({
        url: "/data/UK_TCD.vrt",
        bidx: "1",
        colormap: JSON.stringify(colormap),
        resampling: "bilinear",
    }).toString();

console.log(tileUrl);

const contourDemConfigs = {
  mapterhorn: {
    url: "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp",
    maxzoom: 15,
  },
  amazon: {
    url: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
    maxzoom: 14,
  },
};
const contourDemSources = new Map();

function getContourDemSource(type) {
  const config = contourDemConfigs[type];
  if (!config) {
    throw new Error(`Unknown contour source: ${type}`);
  }

  if (!contourDemSources.has(type)) {
    const source = new mlcontour.DemSource({
      url: config.url,
      encoding: "terrarium",
      maxzoom: config.maxzoom,
      worker: true,
      cacheSize: 100,
      timeoutMs: 10_000,
    });
    source.setupMaplibre(maplibregl);
    contourDemSources.set(type, source);
  }

  return contourDemSources.get(type);
}

//  Style Loader - fetches and merges style layers
async function loadStyle() {
  let base, land, water, paths, roads, buildings;
  base = await (await fetch("./style/base.json")).json();
  land = await (await fetch("./style/land.json")).json();
  water = await (await fetch("./style/water.json")).json();
  const contourType = document.getElementById("contour-type").value;
  const contourInterval = Number(document.getElementById("contour-int").value);
  const contourVersion = document.querySelector(
    'input[name="contour-version"]:checked'
  ).value;

  if (!Number.isFinite(contourInterval) || contourInterval <= 0) {
    throw new Error("Contour interval must be a positive number");
  }

  if (mapStyle === "Forest") {
    paths = await (await fetch("./style/forest/paths.json")).json();
    roads = await (await fetch("./style/forest/roads.json")).json();
    buildings = await (await fetch("./style/forest/buildings.json")).json();
  } else if (mapStyle === "Sprint") {
    paths = await (await fetch("./style/sprint/paths.json")).json();
    roads = await (await fetch("./style/sprint/roads.json")).json();
    buildings = await (await fetch("./style/sprint/buildings.json")).json();
  }

  let activeLandformLayers = [];
  if (contourType !== "none") {
    const demSource = getContourDemSource(contourType);
    base.sources.contours = {
      type: "vector",
      tiles: [
        demSource.contourProtocolUrl({
          multiplier: 1,
          thresholds: {
            11: [contourInterval, contourInterval * 5],
            12: [contourInterval, contourInterval * 5],
            14: [contourInterval, contourInterval * 5],
            15: [contourInterval, contourInterval * 5],
          },
          contourLayer: "contours",
          elevationKey: "ele",
          levelKey: "level",
          extent: 16256,
          buffer: 1,
        }),
      ],
      maxzoom: contourDemConfigs[contourType].maxzoom,
    };

    if (contourVersion === "experimental") {
      base.sources.landforms = {
        type: "vector",
        tiles: [
          demSource.landformProtocolUrl({
            features: [
              "knolls",
              "depressions",
              "banks",
              "gullies",
              "walls",
              "formLines",
              "brokenGround",
              "boulders",
            ],
          }),
        ],
        maxzoom: 15,
        minzoom: 14,
      };
      activeLandformLayers = landformLayers;
    } else {
      activeLandformLayers = landformLayers.filter(
        (layer) => layer.id === "contours"
      );
    }
  }

  const buildingsEnabled = document.getElementById("3d-buildings-toggle").checked;
  const buildingLayers = buildings.layers.map((layer) => {
    if (layer.id !== "buildings-2d" && layer.id !== "buildings-3d") {
      return layer;
    }

    return {
      ...layer,
      layout: {
        ...layer.layout,
        visibility:
          layer.id === "buildings-3d"
            ? buildingsEnabled
              ? "visible"
              : "none"
            : buildingsEnabled
              ? "none"
              : "visible",
      },
    };
  });

  const placenamesLayer = {
    id: "Placenames",
    type: "symbol",
    source: "osm",
    "source-layer": "place",
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Regular"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 6, 10, 12, 16],
      visibility: document.getElementById("placenames").checked
        ? "visible"
        : "none",
    },
    paint: {
      "text-color": "#222222",
      "text-halo-color": "#ffffff",
      "text-halo-width": 2,
      "text-halo-blur": 1,
      "text-opacity": 1,
    },
  };

  base.layers = [
    ...base.layers,
    ...land.layers.filter((layer) => layer.id !== "hillshade"),
    ...activeLandformLayers,
    ...water.layers,
    ...paths.layers,
    ...roads.layers,
    ...buildingLayers,
    placenamesLayer,
  ];

  return base;
}

let styleUpdateId = 0;
async function updateStyle() {
  const updateId = ++styleUpdateId;
  const newStyle = await loadStyle();
  if (map && updateId === styleUpdateId) {
    map.setStyle(newStyle, { diff: false });
  }
}

document.getElementById("style-select").onchange = (e) => {
  mapStyle = e.target.value;
  updateStyle();
};

//  Location 
const geolocate = new maplibregl.GeolocateControl({
  positionOptions: { enableHighAccuracy: true },
  trackUserLocation: true,
  showUserHeading: true
});

// Save/restore map position
function saveMapState() {
  if (!map) return;
  const center = map.getCenter(); 
  localStorage.setItem(
    MAP_STATE_KEY,
    JSON.stringify({
      lng: center.lng,
      lat: center.lat,
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      pitch: map.getPitch(),
      terrain: map.getTerrain() !== null
    })
  );
}

function loadMapState() {
  // 1. Try URL hash first (#zoom/lat/lng)
  if (location.hash.length > 1) {
      const parts = location.hash.substring(1).split("/");
      if (parts.length === 3) {
          const zoom = parseFloat(parts[0]);
          const lat = parseFloat(parts[1]);
          const lng = parseFloat(parts[2]);
          if (
              !isNaN(zoom) &&
              !isNaN(lat) &&
              !isNaN(lng)
          ) {
              return {
                  center: [lng, lat],
                  zoom: zoom,
                  bearing: 0,
                  pitch: 0,
                  terrain: false
              };
          }
      }
  }
  // 2. Try localStorage
  const state = localStorage.getItem(MAP_STATE_KEY);
  if (state) {
      try {
          const saved = JSON.parse(state);
          // Update URL hash from saved location
          window.history.replaceState(
              null,
              "",
              `#${saved.zoom.toFixed(2)}/${saved.lat.toFixed(5)}/${saved.lng.toFixed(5)}`
          );
          return {
              center: [
                  saved.lng,
                  saved.lat
              ],
              zoom: saved.zoom,
              bearing: saved.bearing ?? 0,
              pitch: saved.pitch ?? 0,
              terrain: saved.terrain ?? false
          };
      } catch(e) {
          console.warn("Invalid saved map state");
      }
  }
  // 3. Default location
  return {
      center: [-2.5420, 54.0022],
      zoom: 5,
      bearing: 0,
      pitch: 0,
      terrain: false
  };
}


document.getElementById("3d-buildings-toggle").addEventListener("change", updateStyle);

// Map Initialization
window.mapReady = loadStyle().then(style => {
  const savedState = loadMapState();
  const parts = location.hash.substring(1).split("/");

  map = new maplibregl.Map({
    container: "map",
    style,
    center: savedState.center,
    zoom: savedState.zoom,
    bearing: savedState.bearing,
    pitch: savedState.pitch,
    terrain: savedState.terrain ? { source: "3d terrain" } : null
  });
  window.osomMap = map;

  map.on("style.load", async () => {
    const [patternImg, marshImg, greenDotImg] = await Promise.all([
      map.loadImage("./patterns/dot.png"),
      map.loadImage("./patterns/marsh.png"),
      map.loadImage("./patterns/greenDot.png"),
    ]);
    if (!map.hasImage("dot")) map.addImage("dot", patternImg.data);
    if (!map.hasImage("marsh")) map.addImage("marsh", marshImg.data);
    if (!map.hasImage("greenDot")) map.addImage("greenDot", greenDotImg.data);
    if (
      document.querySelector('input[name="contour-version"]:checked').value ===
      "experimental"
    ) {
      registerLandformIcons(map);
    }

    if (!map.__initialized) {
      map.addControl(new maplibregl.NavigationControl());
      map.addControl(geolocate);
      map.addControl(
        new maplibregl.ScaleControl({ maxWidth: 200, unit: "metric" }),
        "bottom-left"
      );
      terrainControl = new maplibregl.TerrainControl({
        source: "3d terrain",
        exaggeration: document.getElementById("terrain-exaggeration").valueAsNumber,
      });
      map.addControl(terrainControl);
      map.__initialized = true;

      map.on("idle", saveMapState);
      map.on("moveend", () => {
        const center = map.getCenter();
        const zoom = map.getZoom();
        window.history.replaceState(
          null,
          "",
          `#${zoom.toFixed(2)}/${center.lat.toFixed(5)}/${center.lng.toFixed(5)}`
        );
        saveMapState();
      });
      window.addEventListener("hashchange", () => {
        const parts = location.hash.substring(1).split("/");
        if (parts.length !== 3) return;
        const zoom = parseFloat(parts[0]);
        const lat = parseFloat(parts[1]);
        const lng = parseFloat(parts[2]);
        if (isNaN(zoom) || isNaN(lat) || isNaN(lng)) return;
        map.flyTo({
          center: [lng, lat],
          zoom,
          bearing: 0,
          pitch: map.getPitch(),
          essential: true,
        });
      });
    }

    if (savedState.terrain) {
      map.setTerrain({
        source: "3d terrain",
        exaggeration: parseFloat(
          document.getElementById("terrain-exaggeration").value
        )
      });
    } else {
      map.setTerrain(null);
    }
  });
});


//UI button handlers
document.getElementById("settings-toggle").onclick = () => {
  document.getElementById("ui-wrapper").classList.toggle("open");
};

document.getElementById("close-settings-btn").onclick = () => {
  document.getElementById("ui-wrapper").classList.remove("open");
};

//buttons to switch between settings sections
document.getElementById("map-settings-btn").onclick = () => {
  document.getElementById("map-settings").style.display = "block";
  document.getElementById("tools-settings").style.display = "none";
  document.getElementById("export-settings").style.display = "none";
};

document.getElementById("tools-settings-btn").onclick = () => {
  document.getElementById("map-settings").style.display = "none";
  document.getElementById("tools-settings").style.display = "block";
  document.getElementById("export-settings").style.display = "none";
};

document.getElementById("export-settings-btn").onclick = () => {
  document.getElementById("map-settings").style.display = "none";
  document.getElementById("tools-settings").style.display = "none";
  document.getElementById("export-settings").style.display = "block";
};


// Terrain exaggeration control
document.getElementById("terrain-exaggeration").addEventListener("change", (e) => {
  const input = e.currentTarget;
  const value = input.valueAsNumber;
  if (!Number.isFinite(value)) {
    input.reportValidity();
    return;
  }

  if (terrainControl) {
    terrainControl.options = {
      ...terrainControl.options,
      exaggeration: value,
    };
  }

  if (map && map.getTerrain()) {
    map.setTerrain({
      source: "3d terrain",
      exaggeration: value,
    });
  }
});

document.getElementById("placenames").addEventListener("change", updateStyle);
document.getElementById("contour-int").addEventListener("change", updateStyle);
document.getElementById("contour-type").addEventListener("change", updateStyle);
document.querySelectorAll('input[name="contour-version"]').forEach((radio) => {
  radio.addEventListener("change", updateStyle);
});