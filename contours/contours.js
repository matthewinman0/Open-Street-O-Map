const response = await fetch(new URL("./landforms.json", import.meta.url));

if (!response.ok) {
  throw new Error(`Failed to load landforms.json: ${response.status}`);
}

const landformData = await response.json();
const landformLayers = landformData.layers;

const BROWN = "#b4561e";
const CONTOUR = "#c9793f";
const BLACK = "#16130f";

function icon(size, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;

  const ctx = canvas.getContext("2d");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  draw(ctx, size);

  return ctx.getImageData(0, 0, size, size);
}

const ICONS = {
  knoll(c, s) {
    c.fillStyle = BROWN;
    c.beginPath();
    c.arc(s / 2, s / 2, s * 0.17, 0, 2 * Math.PI);
    c.fill();
  },

  elongated_knoll(c, s) {
    c.fillStyle = BROWN;
    c.beginPath();
    c.ellipse(s / 2, s / 2, s * 0.12, s * 0.3, 0, 0, 2 * Math.PI);
    c.fill();
  },

  depression(c, s) {
    c.strokeStyle = BROWN;
    c.lineWidth = s * 0.08;
    c.beginPath();
    c.arc(s / 2, s * 0.42, s * 0.24, 0, Math.PI);
    c.stroke();
  },

  pit(c, s) {
    c.strokeStyle = BROWN;
    c.lineWidth = s * 0.08;
    c.beginPath();
    c.moveTo(s * 0.28, s * 0.3);
    c.lineTo(s / 2, s * 0.7);
    c.lineTo(s * 0.72, s * 0.3);
    c.stroke();
  },

  boulder(c, s) {
    c.fillStyle = BLACK;
    c.beginPath();
    c.moveTo(s / 2, s * 0.3);
    c.lineTo(s * 0.64, s * 0.62);
    c.lineTo(s * 0.36, s * 0.62);
    c.closePath();
    c.fill();
  },

  large_boulder(c, s) {
    c.fillStyle = BLACK;
    c.beginPath();
    c.moveTo(s / 2, s * 0.2);
    c.lineTo(s * 0.72, s * 0.74);
    c.lineTo(s * 0.28, s * 0.74);
    c.closePath();
    c.fill();
  },
};

const kind = (list) => [
  "in",
  ["get", "kind"],
  ["literal", list],
];

const colorByKind = [
  "match",
  ["get", "kind"],
  "cliff",
  BLACK,
  "impassable_cliff",
  BLACK,
  BROWN,
];

const GROUPS = [
  {
    title: "Base",
    items: [
      { name: "Hillshade", code: "", layers: ["hills"], on: true },
      { name: "Contours", code: "101", layers: ["contours"], on: true },
    ],
  },
  {
    title: "Detected landforms",
    items: [
      {
        name: "Form lines",
        code: "103",
        layers: ["form-lines"],
        on: true,
      },
      {
        name: "Earth banks and cliffs",
        code: "104 201 202",
        layers: ["banks", "bank-ticks"],
        on: true,
      },
      {
        name: "Earth walls",
        code: "105 106",
        layers: ["walls", "walls-ruined"],
        on: true,
      },
      {
        name: "Erosion gullies",
        code: "107 108",
        layers: ["gullies"],
        on: true,
      },
      {
        name: "Knolls",
        code: "109 110",
        layers: ["knolls"],
        on: true,
      },
      {
        name: "Depressions and pits",
        code: "111 112",
        layers: ["depressions"],
        on: true,
      },
      {
        name: "Broken ground",
        code: "113 114",
        layers: ["broken-ground"],
        on: true,
      },
      {
        name: "Boulder candidates",
        code: "204 205",
        layers: ["boulders"],
        on: false,
      },
    ],
  },
];

// Apply colours and filters to the JSON definitions.
const layers = landformLayers.map((layer) => {
  const updated = structuredClone(layer);

  if (updated.paint) {
    if (updated.paint["fill-color"] === "#a77b50") {
      updated.paint["fill-color"] = BROWN;
    }
    if (updated.paint["line-color"] === "#a77b50") {
      updated.paint["line-color"] = CONTOUR;
    }
  }

  if (updated.id === "banks") {
    updated.paint["line-color"] = colorByKind;
  }
  if (updated.id === "banks" || updated.id === "bank-ticks") {
    updated.paint["line-color"] = colorByKind;
  }

  return updated;
});

// Register custom MapLibre images.
function registerLandformIcons(map, size = 32) {
  Object.entries(ICONS).forEach(([name, draw]) => {
    if (!map.hasImage(name)) {
      map.addImage(name, icon(size, draw), {
        pixelRatio: 2,
      });
    }
  });
}

export {
  layers as default,
  layers,
  ICONS,
  GROUPS,
  registerLandformIcons,
  kind,
  colorByKind,
};
