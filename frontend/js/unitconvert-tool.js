// Unit Converter — live conversion across metric, imperial and traditional units.
var UnitConvertTool = (function () {
  var HISTORY_KEY = "unitconvert_history";
  var MAX_HISTORY = 20;
  var activeCategoryId = "radix";
  var drafts = {};
  var dirtyInputs = {};

  function t(key) { return (window.__t && window.__t(key)) || key; }

  function ratioUnit(id, labelKey, symbol, factor) {
    return { id: id, labelKey: labelKey, symbol: symbol, factor: factor };
  }

  var CATEGORIES = [
    {
      id: "radix", defaultUnit: "decimal", defaultValue: "255",
      units: [
        { id: "binary", labelKey: "binary", symbol: "BIN", radix: 2 },
        { id: "octal", labelKey: "octal", symbol: "OCT", radix: 8 },
        { id: "decimal", labelKey: "decimal", symbol: "DEC", radix: 10 },
        { id: "hexadecimal", labelKey: "hexadecimal", symbol: "HEX", radix: 16 }
      ]
    },
    {
      id: "length", defaultUnit: "m", defaultValue: "1",
      units: [
        ratioUnit("m", "meter", "m", 1), ratioUnit("km", "kilometer", "km", 1000),
        ratioUnit("cm", "centimeter", "cm", 0.01), ratioUnit("mm", "millimeter", "mm", 0.001),
        ratioUnit("in", "inch", "in", 0.0254), ratioUnit("ft", "foot", "ft", 0.3048),
        ratioUnit("yd", "yard", "yd", 0.9144), ratioUnit("mi", "mile", "mi", 1609.344),
        ratioUnit("chi", "chi", "市尺", 1 / 3), ratioUnit("zhang", "zhang", "丈", 10 / 3),
        ratioUnit("li", "li", "华里", 500)
      ]
    },
    {
      id: "area", defaultUnit: "m2", defaultValue: "1",
      units: [
        ratioUnit("m2", "squareMeter", "m²", 1), ratioUnit("km2", "squareKilometer", "km²", 1000000),
        ratioUnit("cm2", "squareCentimeter", "cm²", 0.0001), ratioUnit("ha", "hectare", "ha", 10000),
        ratioUnit("mu", "mu", "亩", 2000 / 3), ratioUnit("in2", "squareInch", "in²", 0.00064516),
        ratioUnit("ft2", "squareFoot", "ft²", 0.09290304), ratioUnit("yd2", "squareYard", "yd²", 0.83612736),
        ratioUnit("acre", "acre", "acre", 4046.8564224)
      ]
    },
    {
      id: "volume", defaultUnit: "l", defaultValue: "1",
      units: [
        ratioUnit("m3", "cubicMeter", "m³", 1), ratioUnit("l", "liter", "L", 0.001),
        ratioUnit("ml", "milliliter", "mL", 0.000001), ratioUnit("cm3", "cubicCentimeter", "cm³", 0.000001),
        ratioUnit("in3", "cubicInch", "in³", 0.000016387064), ratioUnit("ft3", "cubicFoot", "ft³", 0.028316846592),
        ratioUnit("usgal", "usGallon", "US gal", 0.003785411784), ratioUnit("impgal", "imperialGallon", "Imp gal", 0.00454609),
        ratioUnit("usfloz", "usFluidOunce", "US fl oz", 0.0000295735295625), ratioUnit("impfloz", "imperialFluidOunce", "Imp fl oz", 0.0000284130625)
      ]
    },
    {
      id: "mass", defaultUnit: "kg", defaultValue: "1",
      units: [
        ratioUnit("kg", "kilogram", "kg", 1), ratioUnit("g", "gram", "g", 0.001),
        ratioUnit("mg", "milligram", "mg", 0.000001), ratioUnit("tonne", "tonne", "t", 1000),
        ratioUnit("jin", "jin", "市斤", 0.5), ratioUnit("liang", "liang", "两", 0.05),
        ratioUnit("lb", "pound", "lb", 0.45359237), ratioUnit("oz", "avoirdupoisOunce", "oz", 0.028349523125),
        ratioUnit("st", "stone", "st", 6.35029318)
      ]
    },
    {
      id: "speed", defaultUnit: "mps", defaultValue: "1",
      units: [
        ratioUnit("mps", "meterPerSecond", "m/s", 1), ratioUnit("kph", "kilometerPerHour", "km/h", 1 / 3.6),
        ratioUnit("mph", "milePerHour", "mph", 0.44704), ratioUnit("fps", "footPerSecond", "ft/s", 0.3048),
        ratioUnit("knot", "knot", "kn", 0.5144444444444445), ratioUnit("mach", "mach", "Mach", 340.29)
      ]
    },
    {
      id: "temperature", defaultUnit: "c", defaultValue: "20",
      units: [
        { id: "c", labelKey: "celsius", symbol: "°C", toBase: function (v) { return v; }, fromBase: function (v) { return v; } },
        { id: "f", labelKey: "fahrenheit", symbol: "°F", toBase: function (v) { return (v - 32) * 5 / 9; }, fromBase: function (v) { return v * 9 / 5 + 32; } },
        { id: "k", labelKey: "kelvin", symbol: "K", toBase: function (v) { return v - 273.15; }, fromBase: function (v) { return v + 273.15; } },
        { id: "r", labelKey: "rankine", symbol: "°R", toBase: function (v) { return v * 5 / 9 - 273.15; }, fromBase: function (v) { return (v + 273.15) * 9 / 5; } }
      ]
    },
    {
      id: "wind", defaultUnit: "beaufort", defaultValue: "3",
      units: [
        ratioUnit("mps", "meterPerSecond", "m/s", 1), ratioUnit("kph", "kilometerPerHour", "km/h", 1 / 3.6),
        ratioUnit("mph", "milePerHour", "mph", 0.44704), ratioUnit("knot", "knot", "kn", 0.5144444444444445),
        { id: "beaufort", labelKey: "beaufort", symbol: "Bft", beaufort: true }
      ]
    },
    {
      id: "data", defaultUnit: "byte", defaultValue: "1",
      units: [
        ratioUnit("bit", "bit", "bit", 0.125), ratioUnit("byte", "byte", "B", 1),
        ratioUnit("kb", "kilobyte", "KB", 1000), ratioUnit("kib", "kibibyte", "KiB", 1024),
        ratioUnit("mb", "megabyte", "MB", 1000000), ratioUnit("mib", "mebibyte", "MiB", 1048576),
        ratioUnit("gb", "gigabyte", "GB", 1000000000), ratioUnit("gib", "gibibyte", "GiB", 1073741824),
        ratioUnit("tb", "terabyte", "TB", 1000000000000), ratioUnit("tib", "tebibyte", "TiB", 1099511627776)
      ]
    },
    {
      id: "time", defaultUnit: "min", defaultValue: "1",
      units: [
        ratioUnit("ns", "nanosecond", "ns", 1e-9), ratioUnit("us", "microsecond", "µs", 1e-6),
        ratioUnit("ms", "millisecond", "ms", 0.001), ratioUnit("sec", "second", "s", 1),
        ratioUnit("min", "minute", "min", 60), ratioUnit("hour", "hour", "h", 3600),
        ratioUnit("day", "day", "d", 86400), ratioUnit("week", "week", "wk", 604800)
      ]
    },
    {
      id: "pressure", defaultUnit: "atm", defaultValue: "1",
      units: [
        ratioUnit("pa", "pascal", "Pa", 1), ratioUnit("kpa", "kilopascal", "kPa", 1000),
        ratioUnit("mpa", "megapascal", "MPa", 1000000), ratioUnit("bar", "bar", "bar", 100000),
        ratioUnit("atm", "atmosphere", "atm", 101325), ratioUnit("psi", "psi", "psi", 6894.757293168),
        ratioUnit("mmhg", "millimeterMercury", "mmHg", 133.322387415), ratioUnit("torr", "torr", "Torr", 133.322368421)
      ]
    },
    {
      id: "energy", defaultUnit: "kwh", defaultValue: "1",
      units: [
        ratioUnit("j", "joule", "J", 1), ratioUnit("kj", "kilojoule", "kJ", 1000),
        ratioUnit("mj", "megajoule", "MJ", 1000000), ratioUnit("wh", "wattHour", "Wh", 3600),
        ratioUnit("kwh", "kilowattHour", "kWh", 3600000), ratioUnit("cal", "calorie", "cal", 4.184),
        ratioUnit("kcal", "kilocalorie", "kcal", 4184), ratioUnit("btu", "btu", "BTU", 1055.05585262),
        ratioUnit("ev", "electronvolt", "eV", 1.602176634e-19)
      ]
    },
    {
      id: "power", defaultUnit: "kw", defaultValue: "1",
      units: [
        ratioUnit("w", "watt", "W", 1), ratioUnit("kw", "kilowatt", "kW", 1000),
        ratioUnit("mw", "megawatt", "MW", 1000000), ratioUnit("ps", "metricHorsepower", "PS", 735.49875),
        ratioUnit("hp", "mechanicalHorsepower", "hp", 745.699871582), ratioUnit("btuh", "btuPerHour", "BTU/h", 0.293071070172)
      ]
    },
    {
      id: "angle", defaultUnit: "deg", defaultValue: "180",
      units: [
        ratioUnit("rad", "radian", "rad", 1), ratioUnit("deg", "degree", "°", Math.PI / 180),
        ratioUnit("grad", "gradian", "gon", Math.PI / 200), ratioUnit("turn", "turn", "turn", Math.PI * 2),
        ratioUnit("arcmin", "arcminute", "′", Math.PI / 10800), ratioUnit("arcsec", "arcsecond", "″", Math.PI / 648000)
      ]
    },
    {
      id: "flow", defaultUnit: "lpm", defaultValue: "1",
      units: [
        ratioUnit("m3s", "cubicMeterPerSecond", "m³/s", 1), ratioUnit("lps", "literPerSecond", "L/s", 0.001),
        ratioUnit("lpm", "literPerMinute", "L/min", 0.001 / 60), ratioUnit("m3h", "cubicMeterPerHour", "m³/h", 1 / 3600),
        ratioUnit("usgpm", "usGallonPerMinute", "US gal/min", 0.003785411784 / 60), ratioUnit("impgpm", "imperialGallonPerMinute", "Imp gal/min", 0.00454609 / 60),
        ratioUnit("cfm", "cubicFootPerMinute", "CFM", 0.028316846592 / 60)
      ]
    },
    {
      id: "cooking", defaultUnit: "uscup", defaultValue: "1",
      units: [
        ratioUnit("ml", "milliliter", "mL", 1), ratioUnit("l", "liter", "L", 1000),
        ratioUnit("ustsp", "usTeaspoon", "US tsp", 4.92892159375), ratioUnit("ustbsp", "usTablespoon", "US tbsp", 14.78676478125),
        ratioUnit("uscup", "usCup", "US cup", 236.5882365), ratioUnit("uspt", "usPint", "US pt", 473.176473),
        ratioUnit("usqt", "usQuart", "US qt", 946.352946), ratioUnit("metrictsp", "metricTeaspoon", "metric tsp", 5),
        ratioUnit("metrictbsp", "metricTablespoon", "metric tbsp", 15), ratioUnit("metriccup", "metricCup", "metric cup", 250)
      ]
    },
    {
      id: "fuel", defaultUnit: "l100km", defaultValue: "7",
      units: [
        { id: "l100km", labelKey: "literPer100Kilometer", symbol: "L/100 km", fuelBase: true, toBase: function (v) { return v; }, fromBase: function (v) { return v; } },
        { id: "kml", labelKey: "kilometerPerLiter", symbol: "km/L", reciprocal: true, toBase: function (v) { return 100 / v; }, fromBase: function (v) { return 100 / v; } },
        { id: "usmpg", labelKey: "usMpg", symbol: "US mpg", reciprocal: true, toBase: function (v) { return 235.214583 / v; }, fromBase: function (v) { return 235.214583 / v; } },
        { id: "impmpg", labelKey: "imperialMpg", symbol: "Imp mpg", reciprocal: true, toBase: function (v) { return 282.480936 / v; }, fromBase: function (v) { return 282.480936 / v; } }
      ]
    }
  ];

  var BEAUFORT = [
    [0, 0, 0.2, 0.25], [1, 0.3, 1.5, 1.55], [2, 1.6, 3.3, 3.35], [3, 3.4, 5.4, 5.45], [4, 5.5, 7.9, 7.95],
    [5, 8.0, 10.7, 10.75], [6, 10.8, 13.8, 13.85], [7, 13.9, 17.1, 17.15], [8, 17.2, 20.7, 20.75],
    [9, 20.8, 24.4, 24.45], [10, 24.5, 28.4, 28.45], [11, 28.5, 32.6, 32.65], [12, 32.7, Infinity, Infinity]
  ];

  function categoryById(id) { return CATEGORIES.find(function (category) { return category.id === id; }); }
  function unitById(category, id) { return category.units.find(function (unit) { return unit.id === id; }); }
  function unitLabel(unit) { return t("unitconvert.units." + unit.labelKey); }

  function parseNumber(raw) {
    var value = String(raw).trim();
    if (!value || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
    var number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function parseRadix(raw, radix) {
    var value = String(raw).trim();
    if (!value || value.length > 4096 || /__|^_|_$/.test(value)) return null;
    var negative = value.charAt(0) === "-";
    if (negative || value.charAt(0) === "+") value = value.slice(1);
    var prefix = { 2: "0b", 8: "0o", 16: "0x" }[radix];
    if (prefix && value.slice(0, 2).toLowerCase() === prefix) value = value.slice(2);
    value = value.replace(/_/g, "");
    var patterns = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i };
    if (!value || !patterns[radix] || !patterns[radix].test(value)) return null;
    try {
      var parsed = BigInt((prefix || "") + value);
      return negative ? -parsed : parsed;
    } catch (e) { return null; }
  }

  // ── Programmer Radix / Bitwise helpers (8/16/32/64-bit BigInt) ──
  function maskFor(bits) {
    return (1n << BigInt(bits)) - 1n;
  }

  function toUnsigned(value, bits) {
    return BigInt(value) & maskFor(bits);
  }

  function toSigned(unsignedVal, bits) {
    var signBit = 1n << BigInt(bits - 1);
    return (unsignedVal & signBit) ? (unsignedVal - (1n << BigInt(bits))) : unsignedVal;
  }

  function parseInputValue(raw, base) {
    var text = String(raw || "").trim().replace(/[_\s]/g, "");
    if (!text) return null;
    if (base) {
      var neg = text.startsWith("-");
      var body = text.replace(/^[+-]/, "");
      if (!body) return null;
      if (base === 16) {
        body = body.replace(/^0x/i, "");
        if (!/^[0-9a-f]+$/i.test(body)) throw new Error("Invalid hex");
        return (neg ? -1n : 1n) * BigInt("0x" + body);
      }
      if (base === 2) {
        body = body.replace(/^0b/i, "");
        if (!/^[01]+$/.test(body)) throw new Error("Invalid binary");
        return (neg ? -1n : 1n) * BigInt("0b" + body);
      }
      if (base === 8) {
        body = body.replace(/^0o/i, "");
        if (!/^[0-7]+$/.test(body)) throw new Error("Invalid octal");
        return (neg ? -1n : 1n) * BigInt("0o" + body);
      }
      if (!/^\d+$/.test(body)) throw new Error("Invalid decimal");
      return (neg ? -1n : 1n) * BigInt(body);
    }
    if (/^[+-]?0x[0-9a-f]+$/i.test(text)) {
      var n16 = text.startsWith("-");
      return (n16 ? -1n : 1n) * BigInt("0x" + text.replace(/^[+-]?0x/i, ""));
    }
    if (/^[+-]?0b[01]+$/i.test(text)) {
      var n2 = text.startsWith("-");
      return (n2 ? -1n : 1n) * BigInt("0b" + text.replace(/^[+-]?0b/i, ""));
    }
    if (/^[+-]?0o[0-7]+$/i.test(text)) {
      var n8 = text.startsWith("-");
      return (n8 ? -1n : 1n) * BigInt("0o" + text.replace(/^[+-]?0o/i, ""));
    }
    if (/^[+-]?\d+$/.test(text)) return BigInt(text);
    throw new Error("Invalid number");
  }

  function convertValue(value, bits, signed) {
    var width = bits || 32;
    var u = toUnsigned(value, width);
    var s = signed ? toSigned(u, width) : u;
    var hexDigits = width / 4;
    var hex = u.toString(16).toUpperCase().padStart(hexDigits, "0");
    var bytes = [];
    for (var i = 0; i < hex.length; i += 2) bytes.push(hex.slice(i, i + 2));
    return {
      unsigned: u,
      dec: s.toString(10),
      hex: hex,
      bin: u.toString(2).padStart(width, "0"),
      oct: u.toString(8),
      bigEndian: bytes.join(" "),
      littleEndian: bytes.slice().reverse().join(" ")
    };
  }

  function bitwiseOps(a, b, shift, bits, signed) {
    var width = bits || 32;
    var m = maskFor(width);
    var ua = toUnsigned(a, width);
    var ub = toUnsigned(b, width);
    var sh = BigInt(Math.max(0, Math.min(width, Number(shift) || 0)));
    function fmt(u) {
      var v = signed ? toSigned(u & m, width) : (u & m);
      return {
        dec: v.toString(10),
        hex: "0x" + (u & m).toString(16).toUpperCase()
      };
    }
    var sar = toSigned(ua, width) >> sh;
    return {
      and: fmt(ua & ub),
      or: fmt(ua | ub),
      xor: fmt(ua ^ ub),
      notA: fmt(~ua & m),
      shl: fmt((ua << sh) & m),
      shrLogical: fmt(ua >> sh),
      shrArithmetic: fmt(sar & m)
    };
  }

  function parseValue(category, unit, raw) {
    return category.id === "radix" ? parseRadix(raw, unit.radix) : parseNumber(raw);
  }

  function convertRadix(category, value) {
    var values = {};
    category.units.forEach(function (unit) {
      values[unit.id] = value.toString(unit.radix).toUpperCase();
    });
    return { baseValue: value, values: values };
  }

  function toBase(unit, value) { return unit.toBase ? unit.toBase(value) : value * unit.factor; }
  function fromBase(unit, value) { return unit.fromBase ? unit.fromBase(value) : value / unit.factor; }

  function formatNumber(value) {
    if (value === Infinity) return "∞";
    if (!Number.isFinite(value)) return "";
    if (Object.is(value, -0)) value = 0;
    var abs = Math.abs(value);
    if ((abs >= 1e12 || (abs > 0 && abs < 1e-8))) return value.toExponential(7).replace(/\.0+(?=e)/, "").replace(/(\.\d*?)0+(?=e)/, "$1");
    return Number(value.toPrecision(10)).toString();
  }

  function beaufortByLevel(level) {
    if (!Number.isInteger(level) || level < 0 || level > 12) return null;
    return BEAUFORT[level];
  }

  function beaufortBySpeed(speed) {
    if (speed < 0) return null;
    for (var i = 0; i < BEAUFORT.length; i += 1) {
      if (speed < BEAUFORT[i][3] || i === BEAUFORT.length - 1) return BEAUFORT[i];
    }
    return BEAUFORT[12];
  }

  function beaufortRepresentative(item) {
    return item[0] === 12 ? item[1] : (item[1] + item[2]) / 2;
  }

  function rangeText(item) {
    return item[0] === 12 ? "≥ " + formatNumber(item[1]) + " m/s" : formatNumber(item[1]) + "–" + formatNumber(item[2]) + " m/s";
  }

  function classificationRangeText(item) {
    var lower = item[0] === 0 ? 0 : BEAUFORT[item[0] - 1][3];
    return item[0] === 12 ? "≥ " + formatNumber(lower) + " m/s" : formatNumber(lower) + "–< " + formatNumber(item[3]) + " m/s";
  }

  function validateValue(category, unit, value) {
    if (unit.beaufort && !beaufortByLevel(value)) return "beaufort";
    if (category.id === "fuel" && value < 0) return "fuel";
    if (category.id === "fuel" && unit.reciprocal && value === 0) return "fuel";
    return "";
  }

  function convert(category, sourceUnit, value) {
    if (category.id === "radix") return convertRadix(category, value);
    if (category.id === "wind") {
      var windBand;
      var windBase;
      if (sourceUnit.beaufort) {
        windBand = beaufortByLevel(value);
        if (!windBand) return null;
        windBase = beaufortRepresentative(windBand);
      } else {
        windBase = toBase(sourceUnit, value);
        windBand = beaufortBySpeed(windBase);
        if (!windBand) return null;
      }
      return {
        baseValue: windBase,
        windBand: windBand,
        values: category.units.reduce(function (result, unit) {
          result[unit.id] = unit.beaufort ? String(windBand[0]) : formatNumber(fromBase(unit, windBase));
          return result;
        }, {})
      };
    }

    var baseValue = toBase(sourceUnit, value);
    if (!Number.isFinite(baseValue)) {
      if (!(category.id === "fuel" && sourceUnit.fuelBase && value === 0 && baseValue === 0)) return null;
    }
    var values = {};
    for (var i = 0; i < category.units.length; i += 1) {
      var unit = category.units[i];
      var converted = fromBase(unit, baseValue);
      var allowsInfinity = category.id === "fuel" && sourceUnit.fuelBase && value === 0 && unit.reciprocal && converted === Infinity;
      if (!Number.isFinite(converted) && !allowsInfinity) return null;
      values[unit.id] = formatNumber(converted);
    }
    return {
      baseValue: baseValue,
      values: values
    };
  }

  function loadHistory() {
    try {
      var list = JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
      return list.filter(function (item) {
        var category = categoryById(item.categoryId);
        var unit = category && unitById(category, item.sourceUnitId);
        return unit && parseValue(category, unit, item.rawValue) !== null;
      }).slice(0, MAX_HISTORY);
    } catch (e) { return []; }
  }

  function saveHistory(categoryId, sourceUnitId, rawValue) {
    var list = loadHistory();
    list = list.filter(function (item) {
      return !(item.categoryId === categoryId && item.sourceUnitId === sourceUnitId && item.rawValue === rawValue);
    });
    list.unshift({ categoryId: categoryId, sourceUnitId: sourceUnitId, rawValue: rawValue });
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY))); } catch (e) {}
  }

  function init(parent) {
    var tabs = CATEGORIES.map(function (category) {
      return '<button class="b64-tab" data-uc-category="' + category.id + '">' + t("unitconvert.tabs." + category.id) + '</button>';
    }).join("");

    parent.innerHTML =
      '<div class="b64-tool">' +
      '  <div class="b64-tabs">' + tabs + '</div>' +
      '  <div class="android-section">' +
      '  <div id="uc-note" class="at-doc-refs"></div>' +
      '  <div id="uc-grid"></div>' +
      '  <div id="uc-status" class="uc-status" aria-live="polite"></div>' +
      '  <div id="uc-radix-workbench" class="radix-tool hidden">' +
      '    <p class="tool-intro">' + t("radix.intro") + '</p>' +
      '    <section class="tool-panel">' +
      '      <div class="radix-controls">' +
      '        <div class="radix-widths" role="group" aria-label="' + t("radix.bitWidth") + '">' +
      [8, 16, 32, 64].map(function (w) {
        return '<button type="button" class="jt-btn' + (w === 32 ? " jt-btn-primary" : "") + '" data-width="' + w + '">' + w + '-bit</button>';
      }).join("") +
      '        </div>' +
      '        <label class="local-check"><input id="radix-signed" type="checkbox" checked> <span>' + t("radix.signed") + '</span></label>' +
      '        <button id="radix-clear" class="jt-btn" type="button">' + t("radix.clear") + '</button>' +
      '        <span id="radix-status" class="jt-msg" role="status"></span>' +
      '      </div>' +
      '      <div class="radix-fields">' +
      '        <label class="tool-field"><span>DEC (10)</span><input id="radix-dec" class="local-code-input" spellcheck="false" autocomplete="off"></label>' +
      '        <label class="tool-field"><span>HEX (16)</span><input id="radix-hex" class="local-code-input" spellcheck="false" autocomplete="off"></label>' +
      '        <label class="tool-field"><span>BIN (2)</span><input id="radix-bin" class="local-code-input" spellcheck="false" autocomplete="off"></label>' +
      '        <label class="tool-field"><span>OCT (8)</span><input id="radix-oct" class="local-code-input" spellcheck="false" autocomplete="off"></label>' +
      '      </div>' +
      '      <div class="radix-endian"><span>Big-Endian: <code id="radix-be"></code></span><span>Little-Endian: <code id="radix-le"></code></span></div>' +
      '    </section>' +
      '    <section class="tool-panel">' +
      '      <h2>' + t("radix.bitGridTitle") + '</h2>' +
      '      <div id="radix-bits" class="radix-bits"></div>' +
      '    </section>' +
      '    <section class="tool-panel">' +
      '      <h2>' + t("radix.bitwiseTitle") + '</h2>' +
      '      <div class="radix-bw-inputs">' +
      '        <label class="tool-field"><span>A</span><input id="radix-a" class="local-code-input" value="0xFF" spellcheck="false"></label>' +
      '        <label class="tool-field"><span>B</span><input id="radix-b" class="local-code-input" value="0x0F" spellcheck="false"></label>' +
      '        <label class="tool-field"><span>' + t("radix.shift") + '</span><input id="radix-shift" class="local-code-input" type="number" min="0" max="64" value="2"></label>' +
      '      </div>' +
      '      <div id="radix-bw-results" class="radix-bw-results"></div>' +
      '    </section>' +
      '  </div>' +
      '  <div id="uc-history" class="history-bar"></div>' +
      '  </div>' +
      '</div>';

    parent.querySelectorAll(".b64-tab[data-uc-category]").forEach(function (button) {
      button.addEventListener("click", function () { switchCategory(this.dataset.ucCategory); });
    });

    bindRadixWorkbench(parent);
    var action = new URLSearchParams(window.location.search).get("action");
    var initialCat = (action && categoryById(action)) ? action : (window.__toolSubpage === "radix" ? "radix" : activeCategoryId);
    switchCategory(initialCat);
    renderHistory();
  }

  function bindRadixWorkbench(parent) {
    var workbench = parent.querySelector("#uc-radix-workbench");
    if (!workbench) return;
    var bits = 32;
    var signed = true;
    var unsignedVal = 255n;
    var decEl = workbench.querySelector("#radix-dec");
    var hexEl = workbench.querySelector("#radix-hex");
    var binEl = workbench.querySelector("#radix-bin");
    var octEl = workbench.querySelector("#radix-oct");
    var statusEl = workbench.querySelector("#radix-status");

    function render(skipSource) {
      var res = convertValue(unsignedVal, bits, signed);
      unsignedVal = res.unsigned;
      if (skipSource !== "dec") decEl.value = res.dec;
      if (skipSource !== "hex") hexEl.value = res.hex;
      if (skipSource !== "bin") binEl.value = res.bin.replace(/(.{4})(?=.)/g, "$1 ");
      if (skipSource !== "oct") octEl.value = res.oct;
      workbench.querySelector("#radix-be").textContent = res.bigEndian;
      workbench.querySelector("#radix-le").textContent = res.littleEndian;
      renderBitGrid(res.bin);
    }

    function renderBitGrid(binStr) {
      var grid = workbench.querySelector("#radix-bits");
      var html = "";
      for (var byteIdx = 0; byteIdx < bits / 8; byteIdx++) {
        html += '<div class="radix-byte">';
        for (var b = 0; b < 8; b++) {
          var bitPos = bits - 1 - (byteIdx * 8 + b);
          var bitVal = binStr.charAt(byteIdx * 8 + b);
          html += '<button type="button" class="radix-bit' + (bitVal === "1" ? " is-one" : "") + '" data-bit="' + bitPos + '" title="bit ' + bitPos + '">' +
            '<span>' + bitVal + '</span><small>' + bitPos + '</small></button>';
        }
        html += '</div>';
      }
      grid.innerHTML = html;
      grid.querySelectorAll(".radix-bit").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var pos = BigInt(this.dataset.bit);
          unsignedVal = (unsignedVal ^ (1n << pos)) & maskFor(bits);
          statusEl.textContent = "";
          render();
        });
      });
    }

    function renderBitwise() {
      var target = workbench.querySelector("#radix-bw-results");
      try {
        var a = parseInputValue(workbench.querySelector("#radix-a").value);
        var b = parseInputValue(workbench.querySelector("#radix-b").value);
        if (a === null || b === null) { target.innerHTML = ""; return; }
        var ops = bitwiseOps(a, b, workbench.querySelector("#radix-shift").value, bits, signed);
        var rows = [
          ["A & B (AND)", ops.and],
          ["A | B (OR)", ops.or],
          ["A ^ B (XOR)", ops.xor],
          ["~A (NOT)", ops.notA],
          ["A << n", ops.shl],
          ["A >>> n", ops.shrLogical],
          ["A >> n", ops.shrArithmetic]
        ];
        target.innerHTML = rows.map(function (r) {
          return '<div class="radix-bw-row"><span>' + r[0] + '</span><code>' + r[1].hex + '</code><small>' + r[1].dec + '</small></div>';
        }).join("");
      } catch (e) {
        target.innerHTML = '<div class="jt-msg jt-msg-error">' + t("radix.invalidInput") + '</div>';
      }
    }

    function bindBase(el, base, key) {
      el.addEventListener("input", function () {
        var text = this.value.trim();
        if (!text) {
          unsignedVal = 0n;
          statusEl.textContent = "";
          render(key);
          return;
        }
        try {
          var val = parseInputValue(text, base);
          unsignedVal = toUnsigned(val, bits);
          statusEl.textContent = "";
          render(key);
        } catch (e) {
          statusEl.className = "jt-msg jt-msg-error";
          statusEl.textContent = t("radix.invalidInput");
        }
      });
    }

    bindBase(decEl, 10, "dec");
    bindBase(hexEl, 16, "hex");
    bindBase(binEl, 2, "bin");
    bindBase(octEl, 8, "oct");

    workbench.querySelectorAll("[data-width]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        bits = Number(this.dataset.width);
        workbench.querySelectorAll("[data-width]").forEach(function (b) {
          b.classList.toggle("jt-btn-primary", b === btn);
        });
        unsignedVal = unsignedVal & maskFor(bits);
        render();
        renderBitwise();
      });
    });

    workbench.querySelector("#radix-signed").addEventListener("change", function () {
      signed = this.checked;
      render();
      renderBitwise();
    });
    workbench.querySelector("#radix-clear").addEventListener("click", function () {
      unsignedVal = 0n;
      statusEl.textContent = "";
      render();
    });

    ["#radix-a", "#radix-b", "#radix-shift"].forEach(function (sel) {
      workbench.querySelector(sel).addEventListener("input", renderBitwise);
    });

    render();
    renderBitwise();
  }

  function switchCategory(categoryId, sourceUnitId, rawValue) {
    var category = categoryById(categoryId);
    if (!category) return;
    activeCategoryId = categoryId;
    document.querySelectorAll(".b64-tab[data-uc-category]").forEach(function (button) {
      var isActive = button.dataset.ucCategory === categoryId;
      button.className = "b64-tab" + (isActive ? " active" : "");
    });
    document.getElementById("uc-note").textContent = t("unitconvert.notes." + category.id);
    var radixWorkbench = document.getElementById("uc-radix-workbench");
    if (radixWorkbench) radixWorkbench.classList.toggle("hidden", categoryId !== "radix");
    renderGrid(category);

    var draft = drafts[categoryId] || { sourceUnitId: category.defaultUnit, rawValue: category.defaultValue };
    if (sourceUnitId) draft = { sourceUnitId: sourceUnitId, rawValue: rawValue };
    setSource(category, draft.sourceUnitId, draft.rawValue);
  }

  function renderGrid(category) {
    var grid = document.getElementById("uc-grid");
    var rows = category.units.map(function (unit) {
      return '<tr class="uc-unit" data-unit="' + unit.id + '">' +
        '<td><label for="uc-input-' + unit.id + '">' + unitLabel(unit) + '</label></td>' +
        '<td><code>' + unit.symbol + '</code></td>' +
        '<td><input id="uc-input-' + unit.id + '" class="crypto-input uc-input" style="width:100%" data-unit="' + unit.id + '" inputmode="' + (category.id === "radix" ? "text" : "decimal") + '" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="' + unitLabel(unit) + '"></td>' +
        '<td><button class="jt-btn uc-copy" data-unit="' + unit.id + '" title="' + t("unitconvert.copy") + '" aria-label="' + t("unitconvert.copy") + ' ' + unitLabel(unit) + '">' + t("unitconvert.copy") + '</button></td>' +
      '</tr>';
    }).join("");
    grid.innerHTML = '<div class="at-table-wrap"><table class="at-table uc-table"><thead><tr><th>' + t("unitconvert.unit") + '</th><th>' + t("unitconvert.symbol") + '</th><th>' + t("unitconvert.value") + '</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';

    grid.querySelectorAll(".uc-input").forEach(function (input) {
      input.addEventListener("input", function () {
        dirtyInputs[category.id + ":" + this.dataset.unit] = true;
        updateFromInput(category, this);
      });
      input.addEventListener("focus", function () { markSource(this.dataset.unit); });
      input.addEventListener("blur", function () { persistInput(category, this); });
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { persistInput(category, this); this.blur(); }
      });
    });

    grid.querySelectorAll(".uc-copy").forEach(function (button) {
      button.addEventListener("click", function () { copyValue(category, this.dataset.unit); });
    });
  }

  function setSource(category, unitId, rawValue) {
    var input = document.querySelector('.uc-input[data-unit="' + unitId + '"]');
    if (!input) return;
    input.value = rawValue;
    updateFromInput(category, input);
  }

  function markSource(unitId) {
    document.querySelectorAll(".uc-unit").forEach(function (card) {
      card.classList.toggle("is-source", card.dataset.unit === unitId);
    });
  }

  function updateFromInput(category, input) {
    var raw = input.value.trim();
    var sourceUnit = unitById(category, input.dataset.unit);
    markSource(sourceUnit.id);
    drafts[category.id] = { sourceUnitId: sourceUnit.id, rawValue: raw };

    if (!raw) {
      document.querySelectorAll(".uc-input").forEach(function (field) { if (field !== input) field.value = ""; });
      setStatus("", "");
      return;
    }

    var value = parseValue(category, sourceUnit, raw);
    if (value === null) { clearOtherInputs(input); setStatus(t(category.id === "radix" ? "unitconvert.invalidRadix" : "unitconvert.invalid"), "error"); return; }
    var validationError = validateValue(category, sourceUnit, value);
    if (validationError === "beaufort") { clearOtherInputs(input); setStatus(t("unitconvert.invalidBeaufort"), "error"); return; }
    if (validationError === "fuel") { clearOtherInputs(input); setStatus(t("unitconvert.invalidFuel"), "error"); return; }

    var result = convert(category, sourceUnit, value);
    if (!result) { clearOtherInputs(input); setStatus(t("unitconvert.invalid"), "error"); return; }

    category.units.forEach(function (unit) {
      var field = document.querySelector('.uc-input[data-unit="' + unit.id + '"]');
      if (field && field !== input) field.value = result.values[unit.id];
    });

    if (category.id === "wind") {
      var key = sourceUnit.beaufort ? (result.windBand[0] === 12 ? "windFromLevelOpen" : "windFromLevel") : "windFromSpeed";
      var range = sourceUnit.beaufort ? rangeText(result.windBand) : classificationRangeText(result.windBand);
      setStatus(t("unitconvert." + key).replace("{level}", result.windBand[0]).replace("{range}", range), "info");
    } else if (category.id === "fuel" && sourceUnit.fuelBase && value === 0) {
      setStatus(t("unitconvert.zeroFuel"), "info");
    } else if (category.id === "speed" && sourceUnit.id === "mach") {
      setStatus(t("unitconvert.machNote"), "info");
    } else if (category.id === "temperature" && result.baseValue < -273.15) {
      setStatus(t("unitconvert.absoluteZero"), "warning");
    } else {
      setStatus(t("unitconvert.ready"), "ok");
    }
  }

  function clearOtherInputs(source) {
    document.querySelectorAll(".uc-input").forEach(function (field) { if (field !== source) field.value = ""; });
  }

  function setStatus(message, type) {
    var status = document.getElementById("uc-status");
    if (!status) return;
    status.className = "uc-status" + (type ? " uc-status-" + type : "");
    status.textContent = message;
  }

  function persistInput(category, input) {
    var dirtyKey = category.id + ":" + input.dataset.unit;
    if (!dirtyInputs[dirtyKey]) return;
    delete dirtyInputs[dirtyKey];
    var raw = input.value.trim();
    var unit = unitById(category, input.dataset.unit);
    var value = parseValue(category, unit, raw);
    if (value === null || validateValue(category, unit, value) || !convert(category, unit, value)) return;
    saveHistory(category.id, unit.id, raw);
    renderHistory();
  }

  function copyValue(category, unitId) {
    var input = document.querySelector('.uc-input[data-unit="' + unitId + '"]');
    if (!input || !input.value) return;
    var unit = unitById(category, unitId);
    var text = input.value + " " + unit.symbol;
    if (category.id === "wind" && unit.beaufort) {
      var band = beaufortByLevel(Number(input.value));
      if (band) text += " (" + rangeText(band) + "; " + t(band[0] === 12 ? "unitconvert.lowerBound" : "unitconvert.midpoint") + ")";
    }
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      setStatus(t("unitconvert.copyFailed"), "error");
      return;
    }
    navigator.clipboard.writeText(text).then(function () {
      if (window.showCopyToast) window.showCopyToast(t("unitconvert.copied"));
    }).catch(function () {
      setStatus(t("unitconvert.copyFailed"), "error");
    });
  }

  function renderHistory() {
    var history = loadHistory();
    var container = document.getElementById("uc-history");
    if (!container) return;
    if (!history.length) { container.innerHTML = ""; return; }
    container.innerHTML = '<span class="history-label">' + t("history.label") + '</span>' + history.map(function (item, index) {
      var category = categoryById(item.categoryId);
      var unit = unitById(category, item.sourceUnitId);
      var label = item.rawValue + " " + unit.symbol + " · " + t("unitconvert.tabs." + category.id);
      return '<button class="history-chip" data-index="' + index + '" title="' + escapeHtml(label) + '">' + escapeHtml(label) + '</button>';
    }).join("");
    container.querySelectorAll(".history-chip").forEach(function (button) {
      button.addEventListener("click", function () {
        var item = history[Number(this.dataset.index)];
        if (item) switchCategory(item.categoryId, item.sourceUnitId, item.rawValue);
      });
    });
  }

  function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  return {
    init: init,
    parseRadix: parseRadix,
    convertRadix: convertRadix,
    convertValue: convertValue,
    bitwiseOps: bitwiseOps,
    parseInputValue: parseInputValue
  };
})();
