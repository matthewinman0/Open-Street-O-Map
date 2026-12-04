import landformLayers, {GROUPS, ICONS, registerLandformIcons, kind, colorByKind,} from "./contours/contours.js";


window.map = null;
let is3D = false;
let mapStyle = "Forest"; // default map style
let mapInitialized = false;
let contourint = 2.5;
const MAP_STATE_KEY = "osomap-map-state";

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

//contour definitions
var demSource = new mlcontour.DemSource({
  url: "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp",
  encoding: "terrarium", // "mapbox" or "terrarium" default="terrarium"
  maxzoom: 15,
  worker: true, // offload isoline computation to a web worker to reduce jank
  cacheSize: 100, // number of most-recent tiles to cache
  timeoutMs: 10_000, // timeout on fetch requests
});
demSource.setupMaplibre(maplibregl);

//  Style Loader - fetches and merges style layers
async function loadStyle() {
  let base, land, water, paths, roads, buildings;
  base = await (await fetch("./style/base.json")).json();
  land = await (await fetch("./style/land.json")).json();
  water = await (await fetch("./style/water.json")).json();
  if (mapStyle === "Forest") {
    paths = await (await fetch("./style/forest/paths.json")).json();
    roads = await (await fetch("./style/forest/roads.json")).json();
    buildings = await (await fetch("./style/forest/buildings.json")).json();
  } else if (mapStyle === "Sprint") {
    paths = await (await fetch("./style/sprint/paths.json")).json();
    roads = await (await fetch("./style/sprint/roads.json")).json();
    buildings = await (await fetch("./style/sprint/buildings.json")).json();
  }
  base.layers = [
    ...base.layers,
    ...land.layers,
    ...water.layers,
    ...paths.layers,
    ...roads.layers,
    ...buildings.layers,
  ];  

  return base;
}

document.getElementById("style-select").onchange = async (e) => {
  mapStyle = e.target.value;
  const newStyle = await loadStyle();
  map.setStyle(newStyle, { diff: false });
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


//  2D/3D Buildings & hillshade
document.getElementById("3d-buildings-toggle").addEventListener("change", (e) => {
  const buildingsEnabled = e.target.checked;

  map.setLayoutProperty(
    "buildings-2d",
    "visibility",
    buildingsEnabled ? "none" : "visible"
  );

  map.setLayoutProperty(
    "buildings-3d",
    "visibility",
    buildingsEnabled ? "visible" : "none"
  );
});

// Terrain exaggeration control
document.getElementById("terrain-exaggeration").onchange = (e) => {
  const value = parseFloat(e.target.value);
  const terrain = map.getTerrain();
  map.setTerrain({
    source: "3d terrain",
    exaggeration: value
  });
};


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
  const patternImg = await map.loadImage("./patterns/dot.png");
  const marshImg = await map.loadImage("./patterns/marsh.png");
  const greenDotImg = await map.loadImage("./patterns/greenDot.png") 
  map.addImage("dot", patternImg.data);
  map.addImage("marsh", marshImg.data);
  map.addImage("greenDot", greenDotImg.data);

    if (!map.__initialized) {
      map.addControl(new maplibregl.NavigationControl());
      map.addControl(geolocate);
      map.addControl(new maplibregl.ScaleControl({maxWidth: 200, unit: "metric"}),"bottom-left");
      map.addControl(
        new maplibregl.TerrainControl({
          source: "3d terrain",
        exaggeration: parseFloat(document.getElementById("terrain-exaggeration").value)
        })
      );
      map.addLayer({
        id: "sand",
        type: "fill",
        source: "osm",
        "source-layer": "landcover",
        filter: ["in", "subclass", "sand", "farmland"],
        paint: {
          "fill-pattern": "dot",
          "fill-opacity": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10, 0.1,
          13, 0.3,
          14, 0.8
          ]
        }
      });
      map.addLayer({
        id: "marsh",
        type: "fill",
        source: "osm",
        "source-layer": "landcover",
        filter: ["in", "subclass", "swamp", "marsh", "mangrove", "bog", "wetland", "reedbed", "wet_meadow"],
        paint: {
          "fill-pattern": "marsh",
          "fill-opacity": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10, 0.1,
          13, 0.3,
          14, 0.8
          ]
        }
      });
      map.addLayer({
        id: "orchard",
        type: "fill",
        source: "osm", 
        "source-layer": "landcover",
        filter: ["in", "subclass", "orchard"],
        paint: {
          "fill-pattern": "greenDot",
          "fill-opacity": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10, 0.1,
          13, 0.3,
          14, 0.8
          ]
        }
      });
    map.__initialized = true;
    }

    if (!map.getSource("contours")) {
      map.addSource("contours", {
        type: "vector",
        tiles: [
          demSource.contourProtocolUrl({
            multiplier: 1,
            thresholds: {
              11: [contourint, contourint * 5],
              12: [contourint, contourint * 5], 
              14: [contourint, contourint * 5],
              15: [contourint, contourint * 5],
            },
            contourLayer: "contours",
            elevationKey: "ele",
            levelKey: "level",
            extent: 16256,
            buffer: 1,
          }),
        ],
        maxzoom: 15,
      });
    }

    if (!map.getSource("landforms")) {
      map.addSource("landforms", {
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
            // make the thresholds stricter or looser here, for example:
            // thresholds: { knollMinHeight: 0.5, steepSlope: 45 },
          }),
        ],
        maxzoom: 15,
        minzoom: 14
      });
    }
    registerLandformIcons(map);

    if (map.getLayer("hillshade")) {
      map.removeLayer("hillshade");
    }
    if (!map.getSource("dem")) {
      map.addSource("dem", {
        type: "raster-dem",
        tiles: ["https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"],
        minzoom: 0,
        maxzoom: 15,
        tileSize: 256,
        encoding: "terrarium",
      });
    }

    landformLayers.forEach(layer => {
      map.addLayer(layer);
    });

    map.addLayer({
      id: "Placenames",
      type: "symbol",
      source: "osm",
      "source-layer": "place",
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          6, 10,
          12, 16
        ]
      },
      paint: {
        "text-color": "#222222",
        "text-halo-color": "#ffffff",
        "text-halo-width": 2 ,
        "text-halo-blur": 1,
        "text-opacity": 1
      }
    });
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
    
    // HUD
    map.on("idle", saveMapState);

    map.on("moveend", () => {
        const center = map.getCenter();
        const zoom = map.getZoom();
        // Update URL
        window.history.replaceState(
            null,
            "",
            `#${zoom.toFixed(2)}/${center.lat.toFixed(5)}/${center.lng.toFixed(5)}`
        );
        // Also save locally
        saveMapState();
    });
    window.addEventListener("hashchange", () => {
      const parts = location.hash.substring(1).split("/");
      if (parts.length !== 3) return;
      const zoom = parseFloat(parts[0]);
      const lat = parseFloat(parts[1]);
      const lng = parseFloat(parts[2]);
      if (
          isNaN(zoom) ||
          isNaN(lat) ||
          isNaN(lng)
      ) return;
      map.flyTo({
          center: [lng, lat],
          zoom: zoom,
          bearing: 0,
          pitch: map.getPitch(),
          essential: true
      });
    });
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
  const value = parseFloat(e.target.value);
  const terrain = map.getTerrain();
  map.setTerrain({
    source: "3d terrain",
    exaggeration: value
  });
});

document.getElementById("placenames").onchange = (e) => {
  const namesEnabled = e.target.checked;
  map.setLayoutProperty(
    "Placenames",
    "visibility",
    namesEnabled ? "visible" : "none"
  );
};

//instances in which contours need updates
document.getElementById("contour-int").onchange = (e) => {
  updateContours();
}
document.getElementById("contour-type").onchange = (e) => {
  updateContours();
}
document.querySelectorAll('input[name="contour-version"]').forEach((radio) => {
  radio.addEventListener("change", updateContours);
});

function updateContours() {
  const contourType = document.getElementById("contour-type");
  const contourInt = document.getElementById("contour-int");
  const value = contourType.value;
  contourint = parseFloat(contourInt.value);

  // Remove existing landform layers safely.
  landformLayers.forEach((layer) => {
    if (map.getLayer(layer.id)) {
      map.removeLayer(layer.id);
    }
  });

  // Remove existing contour layer.
  if (map.getLayer("contours")) {
    map.removeLayer("contours");
  }

  // Remove old sources safely.
  if (map.getSource("landforms")) {
    map.removeSource("landforms");
  }

  if (map.getSource("contours")) {
    map.removeSource("contours");
  }

  // No contours or landforms selected.
  if (value === "none") {
    return;
  }

  // Select DEM source.
  let demUrl;

  if (value === "mapterhorn") {
    demUrl = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
  } else if (value === "amazon") {
    demUrl =
      "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
  } else {
    console.error("Unknown contour source:", value);
    return;
  }

  // Create DEM source.
  const selectedDemSource = new mlcontour.DemSource({
    url: demUrl,
    encoding: "terrarium",
    maxzoom: 14,
    worker: true,
    cacheSize: 100,
    timeoutMs: 10000,
  });

  selectedDemSource.setupMaplibre(maplibregl);

  // Add contour vector source.
  map.addSource("contours", {
    type: "vector",
    tiles: [
      selectedDemSource.contourProtocolUrl({
        multiplier: 1,
        thresholds: {
          11: [contourint, contourint * 5],
          12: [contourint, contourint * 5],
          14: [contourint, contourint * 5],
        },
        contourLayer: "contours",
        elevationKey: "ele",
        levelKey: "level",
        extent: 16256,
        buffer: 1,
      }),
    ],
    maxzoom: 14,
  });

  // Add landform vector source.
  const contourVersion = document.querySelector('input[name="contour-version"]:checked').value;
  if (contourVersion === "experimental") {
    map.addSource("landforms", {
      type: "vector",
      tiles: [
        selectedDemSource.landformProtocolUrl({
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
      maxzoom: 14,
      minzoom: 14,
    });

    // Register landform icons.
    registerLandformIcons(map);

    // Re-add all landform layers.
    landformLayers.forEach((layer) => {
      if (!map.getLayer(layer.id)) {
        map.addLayer(layer);
      }
    });
  }

  // Recreate contour layer.
  if (!map.getLayer("contours")) {
    map.addLayer({
      id: "contours",
      type: "line",
      source: "contours",
      "source-layer": "contours",
      paint: {
        "line-color": "rgba(0,0,0,0.5)",
        "line-width": [
          "match",
          ["get", "level"],
          1, 1,
          0.5,
        ],
      },
    });
  }
}