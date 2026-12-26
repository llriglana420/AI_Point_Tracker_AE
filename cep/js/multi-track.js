(function (global) {
  "use strict";

  function positionIndex(result, absoluteFrame) {
    var positions = result && result.tracks && result.tracks[0] && result.tracks[0].positions;
    if (!positions) return -1;
    var index = Math.round(absoluteFrame) - (Number(result.start_frame) || 0);
    return index >= 0 && index < positions.length ? index : -1;
  }

  function makePointResult(payload, trackData, pointIndex) {
    var result = {};
    for (var key in payload) {
      if (Object.prototype.hasOwnProperty.call(payload, key)) result[key] = payload[key];
    }
    result.tracks = [trackData];
    result.tracks[0].point = pointIndex || 0;
    return result;
  }

  function isJumpAt(result, index, sourceWidth, sourceHeight) {
    var track = result && result.tracks ? result.tracks[0] : null;
    var positions = track && track.positions;
    if (!positions || index <= 0 || index >= positions.length) return false;
    var occluded = track.occluded || [];
    if (occluded[index] || occluded[index - 1]) return false;
    var current = positions[index];
    var previous = positions[index - 1];
    if (!current || !previous) return false;
    if (current[0] < 0 || current[1] < 0 || current[0] >= sourceWidth || current[1] >= sourceHeight) return true;
    var dx = current[0] - previous[0];
    var dy = current[1] - previous[1];
    return Math.sqrt(dx * dx + dy * dy) > Math.max(40, sourceWidth * 0.12);
  }

  function enabledMembers(group, allPoints) {
    return allPoints.filter(function (point) { return point.groupId === group.id && point.enabled; });
  }

  function chainAnchors(group, allPoints) {
    var list = enabledMembers(group, allPoints).slice().sort(function (a, b) { return a.frame - b.frame; });
    var result = [];
    var seenFrames = {};
    for (var i = 0; i < list.length; i++) {
      if (seenFrames[list[i].frame]) continue;
      seenFrames[list[i].frame] = true;
      result.push(list[i]);
    }
    return result;
  }

  function anchorPosition(point) {
    var idx = positionIndex(point.result, point.frame);
    if (point.manualFrames && point.manualFrames[point.frame] && point.result && point.result.tracks &&
        point.result.tracks[0] && idx >= 0) {
      var pos = point.result.tracks[0].positions[idx];
      if (pos) return [Number(pos[0]), Number(pos[1])];
    }
    return [Number(point.x), Number(point.y)];
  }

  /* Non-overlapping temporal chain batches. Every anchor owns its segment in point.result. */
  function buildChainSegments(group, allPoints, trimMin, trimMax) {
    var anchors = chainAnchors(group, allPoints).filter(function (point) {
      return point.frame >= trimMin && point.frame <= trimMax;
    });
    if (!anchors.length) return [];
    if (anchors.length === 1) {
      var only = anchors[0];
      var onlyPos = anchorPosition(only);
      return [{
        frame: only.frame, point: only, seedX: onlyPos[0], seedY: onlyPos[1],
        direction: null, trimStart: trimMin, trimEnd: trimMax + 1
      }];
    }
    var segments = [];
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var pos = anchorPosition(a);
      var trimStart, trimEnd, direction;
      if (i === 0) {
        direction = "both";
        trimStart = trimMin;
        trimEnd = anchors[1].frame + 1;
      } else if (i === anchors.length - 1) {
        direction = "forward";
        trimStart = a.frame;
        trimEnd = trimMax + 1;
      } else {
        direction = "forward";
        trimStart = a.frame;
        trimEnd = anchors[i + 1].frame + 1;
      }
      segments.push({
        frame: a.frame, point: a, seedX: pos[0], seedY: pos[1],
        direction: direction, trimStart: trimStart, trimEnd: trimEnd
      });
    }
    return segments;
  }

  function applyGroupManualOverrides(group, result) {
    if (!result || !result.tracks || !result.tracks[0]) return result;
    var track = result.tracks[0];
    var start = Number(result.start_frame) || 0;
    var groupManual = group.manualPositions || {};
    var manualArr = track.manual ? track.manual.slice() : track.positions.map(function () { return false; });
    for (var manualKey in groupManual) {
      if (!Object.prototype.hasOwnProperty.call(groupManual, manualKey) || !groupManual[manualKey]) continue;
      var mOff = Math.round(Number(manualKey)) - start;
      if (mOff >= 0 && mOff < track.positions.length) {
        track.positions[mOff] = [Number(groupManual[manualKey][0]), Number(groupManual[manualKey][1])];
        track.occluded[mOff] = false;
        manualArr[mOff] = true;
      }
    }
    track.manual = manualArr;
    return result;
  }

  function buildChainResult(group, allPoints) {
    if (group.customTrack && group.customTrack.tracks && group.customTrack.tracks[0]) {
      var copy = {};
      for (var ck in group.customTrack) {
        if (Object.prototype.hasOwnProperty.call(group.customTrack, ck)) copy[ck] = group.customTrack[ck];
      }
      copy.tracks = [{
        point: 0,
        positions: group.customTrack.tracks[0].positions.map(function (p) { return p ? [p[0], p[1]] : p; }),
        occluded: group.customTrack.tracks[0].occluded.slice()
      }];
      return applyGroupManualOverrides(group, copy);
    }
    var members = enabledMembers(group, allPoints).filter(function (point) {
      return point.result && point.result.tracks && point.result.tracks[0] &&
        point.result.tracks[0].positions && point.result.tracks[0].positions.length;
    });
    if (!members.length) return null;

    var start = members[0].result.start_frame || 0;
    var end = start + members[0].result.tracks[0].positions.length;
    var i;
    for (i = 1; i < members.length; i++) {
      var s = Number(members[i].result.start_frame) || 0;
      var e = s + members[i].result.tracks[0].positions.length;
      if (s < start) start = s;
      if (e > end) end = e;
    }

    var anchors = chainAnchors(group, allPoints);
    var anchorMap = {};
    for (i = 0; i < anchors.length; i++) anchorMap[anchors[i].frame] = anchors[i];

    var length = end - start;
    var positions = new Array(length);
    var occluded = new Array(length);
    var manual = new Array(length);
    for (var off = 0; off < length; off++) {
      var abs = start + off;
      var pinned = anchorMap[abs];
      if (pinned) {
        positions[off] = anchorPosition(pinned);
        occluded[off] = false;
        manual[off] = true;
        continue;
      }
      /* Half-open intervals: [anchor_i, anchor_{i+1}) belong to anchor_i; tail belongs to last anchor. */
      var owner = anchors.length ? anchors[anchors.length - 1] : members[0];
      for (i = 1; i < anchors.length; i++) {
        if (abs < anchors[i].frame) { owner = anchors[i - 1]; break; }
      }
      var chosen = null;
      if (owner) {
        var oIdx = positionIndex(owner.result, abs);
        var oTrack = owner.result.tracks[0];
        if (oIdx >= 0 && oTrack.positions[oIdx]) {
          chosen = {pos: oTrack.positions[oIdx], occ: !!oTrack.occluded[oIdx], man: !!(owner.manualFrames && owner.manualFrames[abs])};
        }
      }
      if (!chosen) {
        for (i = 0; i < members.length; i++) {
          var mIdx = positionIndex(members[i].result, abs);
          var mTrack = members[i].result.tracks[0];
          if (mIdx >= 0 && mTrack.positions[mIdx] && !mTrack.occluded[mIdx]) {
            chosen = {pos: mTrack.positions[mIdx], occ: false, man: !!(members[i].manualFrames && members[i].manualFrames[abs])};
            break;
          }
        }
      }
      if (chosen) {
        positions[off] = [Number(chosen.pos[0]), Number(chosen.pos[1])];
        occluded[off] = chosen.occ;
        manual[off] = chosen.man;
      } else {
        positions[off] = [0, 0];
        occluded[off] = true;
        manual[off] = false;
      }
    }

    var result = {};
    for (var key in members[0].result) {
      if (Object.prototype.hasOwnProperty.call(members[0].result, key)) result[key] = members[0].result[key];
    }
    result.start_frame = start;
    result.frame_count = length;
    result.tracks = [{point: 0, positions: positions, occluded: occluded, manual: manual}];
    return applyGroupManualOverrides(group, result);
  }

  function fitSimilarity(pairs) {
    var n = pairs.length;
    if (n < 2) return null;
    var crx = 0, cry = 0, ccx = 0, ccy = 0, i;
    for (i = 0; i < n; i++) {
      crx += pairs[i].rx; cry += pairs[i].ry;
      ccx += pairs[i].cx; ccy += pairs[i].cy;
    }
    crx /= n; cry /= n; ccx /= n; ccy /= n;
    var sumU2 = 0, a = 0, b = 0;
    for (i = 0; i < n; i++) {
      var ux = pairs[i].rx - crx, uy = pairs[i].ry - cry;
      var vx = pairs[i].cx - ccx, vy = pairs[i].cy - ccy;
      sumU2 += ux * ux + uy * uy;
      a += ux * vx + uy * vy;
      b += ux * vy - uy * vx;
    }
    if (sumU2 < 1e-6) return null;
    a /= sumU2; b /= sumU2;
    var angle = Math.atan2(b, a) * 180 / Math.PI;
    var scale = Math.sqrt(a * a + b * b);
    var spread = Math.sqrt(sumU2 / n);
    var residuals = [];
    var maxResidual = -1, worstIndex = -1;
    for (i = 0; i < n; i++) {
      var ux2 = pairs[i].rx - crx, uy2 = pairs[i].ry - cry;
      var px = ccx + a * ux2 - b * uy2, py = ccy + b * ux2 + a * uy2;
      var dx = pairs[i].cx - px, dy = pairs[i].cy - py;
      var r = Math.sqrt(dx * dx + dy * dy);
      residuals.push(r);
      if (r > maxResidual) { maxResidual = r; worstIndex = i; }
    }
    return {
      a: a, b: b, angle: angle, scale: scale, spread: spread,
      crx: crx, cry: cry, ccx: ccx, ccy: ccy,
      maxResidual: maxResidual, worstIndex: worstIndex
    };
  }

  function pairResidual(pair, sim) {
    var ux = pair.rx - sim.crx, uy = pair.ry - sim.cry;
    var px = sim.ccx + sim.a * ux - sim.b * uy;
    var py = sim.ccy + sim.b * ux + sim.a * uy;
    var dx = pair.cx - px, dy = pair.cy - py;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /* Pair-consensus fit with temporal continuity tie-break (handles 3-point outlier ambiguity). */
  function robustFit(pairs, prevAngle, prevScale) {
    if (pairs.length < 3) return fitSimilarity(pairs);
    var base = fitSimilarity(pairs);
    var threshold = Math.max(15, (base ? base.spread : 0) * 0.18);
    var bestInliers = pairs;
    var bestCount = -1;
    var bestCost = Infinity;

    for (var i = 0; i < pairs.length; i++) {
      for (var j = i + 1; j < pairs.length; j++) {
        var candidate = fitSimilarity([pairs[i], pairs[j]]);
        if (!candidate) continue;
        var inliers = [];
        var sumSq = 0;
        for (var k = 0; k < pairs.length; k++) {
          var r = pairResidual(pairs[k], candidate);
          if (r <= threshold) { inliers.push(pairs[k]); sumSq += r * r; }
        }
        var temporalCost = 0;
        if (candidate.scale > 0 && prevScale > 0) {
          var da = candidate.angle - prevAngle;
          while (da > 180) da -= 360;
          while (da < -180) da += 360;
          temporalCost = Math.abs(da) * 0.6 + Math.abs(Math.log(candidate.scale / prevScale)) * 180;
        }
        var cost = sumSq + temporalCost;
        if (inliers.length > bestCount || (inliers.length === bestCount && cost < bestCost)) {
          bestCount = inliers.length;
          bestCost = cost;
          bestInliers = inliers;
        }
      }
    }
    return fitSimilarity(bestInliers);
  }

  function buildTransformResult(group, allPoints) {
    var options = group.transform || {position: true, rotation: false, scale: false};
    var rawMembers = enabledMembers(group, allPoints).filter(function (point) {
      return point.result && point.result.tracks && point.result.tracks[0] &&
        point.result.tracks[0].positions && point.result.tracks[0].positions.length;
    });
    if (!rawMembers.length) return null;

    var refFrame = typeof group.referenceFrame === "number" ? group.referenceFrame : rawMembers[0].point.frame;
    var start = rawMembers[0].result.start_frame || 0;
    var end = start + rawMembers[0].result.tracks[0].positions.length;
    var i, j;
    var members = [];
    for (i = 0; i < rawMembers.length; i++) {
      var pt = rawMembers[i];
      var s = Number(pt.result.start_frame) || 0;
      var e = s + pt.result.tracks[0].positions.length;
      if (s < start) start = s;
      if (e > end) end = e;
      var rIdx = positionIndex(pt.result, refFrame);
      var refPos = (rIdx >= 0 && pt.result.tracks[0].positions[rIdx]) ? pt.result.tracks[0].positions[rIdx] : [pt.x, pt.y];
      members.push({
        start: s, positions: pt.result.tracks[0].positions, occluded: pt.result.tracks[0].occluded || [],
        manual: pt.manualFrames || {}, rx: Number(refPos[0]), ry: Number(refPos[1])
      });
    }

    var length = end - start;
    var positions = new Array(length);
    var occluded = new Array(length);
    var manual = new Array(length);
    var rotation = new Array(length);
    var scale = new Array(length);
    var prevSimAngle = 0, prevSimScale = 1;
    for (var off = 0; off < length; off++) {
      var abs = start + off;
      var pairs = [];
      var manualFlag = false;
      for (j = 0; j < members.length; j++) {
        var m = members[j];
        var idx = abs - m.start;
        if (idx < 0 || idx >= m.positions.length || m.occluded[idx] || !m.positions[idx]) continue;
        pairs.push({rx: m.rx, ry: m.ry, cx: Number(m.positions[idx][0]), cy: Number(m.positions[idx][1])});
        if (m.manual[abs]) manualFlag = true;
      }
      var prevAngle = rotation[off - 1] !== null && rotation[off - 1] !== undefined ? rotation[off - 1] : prevSimAngle;
      var prevScale = scale[off - 1] ? scale[off - 1][0] / 100 : prevSimScale;
      var sim = robustFit(pairs, prevAngle, prevScale);
      if (sim && pairs.length >= 3) {
        /* Position uses only consensus inliers, not a rejected outlier marker. */
        var filtered = [];
        for (j = 0; j < pairs.length; j++) if (pairResidual(pairs[j], sim) <= Math.max(15, sim.spread * 0.18)) filtered.push(pairs[j]);
        if (filtered.length >= 2) pairs = filtered;
        sim = fitSimilarity(pairs);
      }
      if (sim) { prevSimAngle = sim.angle; prevSimScale = sim.scale; }
      manual[off] = manualFlag;
      rotation[off] = null;
      scale[off] = null;
      if (!pairs.length) {
        occluded[off] = true;
        positions[off] = [0, 0];
        continue;
      }
      occluded[off] = false;
      var sx = 0, sy = 0;
      for (j = 0; j < pairs.length; j++) { sx += pairs[j].cx; sy += pairs[j].cy; }
      positions[off] = [sx / pairs.length, sy / pairs.length];
      if (sim) {
        rotation[off] = sim.angle;
        scale[off] = [sim.scale * 100, sim.scale * 100];
      }
    }

    var result = {};
    for (var key in rawMembers[0].result) {
      if (Object.prototype.hasOwnProperty.call(rawMembers[0].result, key)) result[key] = rawMembers[0].result[key];
    }
    result.start_frame = start;
    result.frame_count = length;
    result.tracks = [{point: 0, positions: positions, occluded: occluded, manual: manual}];
    result.rotation = options.rotation ? rotation : [];
    result.scale = options.scale ? scale : [];
    return result;
  }

  function chainOwnerIntervals(group, allPoints) {
    var allEnabled = enabledMembers(group, allPoints);
    var withResults = allEnabled.filter(function (point) {
      return point.result && point.result.tracks && point.result.tracks[0] &&
        point.result.tracks[0].positions && point.result.tracks[0].positions.length;
    });
    if (!withResults.length) return [];
    var start = Number(withResults[0].result.start_frame) || 0;
    var end = start + withResults[0].result.tracks[0].positions.length;
    for (var i = 1; i < withResults.length; i++) {
      var s = Number(withResults[i].result.start_frame) || 0;
      var e = s + withResults[i].result.tracks[0].positions.length;
      if (s < start) start = s;
      if (e > end) end = e;
    }
    if (group.customTrack && group.customTrack.tracks && group.customTrack.tracks[0]) {
      var cs = Number(group.customTrack.start_frame) || 0;
      var ce = cs + group.customTrack.tracks[0].positions.length;
      if (cs < start) start = cs;
      if (ce > end) end = ce;
    }
    var anchors = chainAnchors(group, allPoints);
    if (!anchors.length) return [{pointId: allEnabled[0].id, start: start, end: end}];
    var intervals = [];
    for (var a = 0; a < anchors.length; a++) {
      var from = a === 0 ? start : Math.max(start, anchors[a].frame);
      var to = a === anchors.length - 1 ? end : Math.min(end, anchors[a + 1].frame);
      if (from < to) intervals.push({pointId: anchors[a].id, start: from, end: to});
    }
    return intervals;
  }

  function pointDiagnosticAccumulator() {
    return {occludedCount: 0, jumpCount: 0, manualCount: 0, firstOccludedFrame: null, firstJumpFrame: null, firstManualFrame: null};
  }

  function chainManualFrameMap(group, allPoints, start, end) {
    var map = {};
    function addKeys(obj) {
      if (!obj) return;
      for (var key in obj) {
        if (!Object.prototype.hasOwnProperty.call(obj, key) || !obj[key]) continue;
        var f = Math.round(Number(key));
        if (f >= start && f < end) map[f] = true;
      }
    }
    addKeys(group.manualPositions);
    enabledMembers(group, allPoints).forEach(function (p) { addKeys(p.manualFrames); });
    var ct = group.customTrack && group.customTrack.tracks && group.customTrack.tracks[0];
    if (ct && ct.manual) {
      var cs = Number(group.customTrack.start_frame) || 0;
      for (var i = 0; i < ct.manual.length; i++) {
        if (ct.manual[i] && cs + i >= start && cs + i < end) map[cs + i] = true;
      }
    }
    return map;
  }

  function collectMemberDiagnostics(group, allPoints, sourceWidth, sourceHeight) {
    var out = {};
    var members = enabledMembers(group, allPoints);
    members.forEach(function (point) { out[point.id] = pointDiagnosticAccumulator(); });

    function scanRange(pointId, result, fromAbs, toAbs, manualMap) {
      if (!result || !result.tracks || !result.tracks[0]) return;
      var stats = out[pointId];
      if (!stats) return;
      var track = result.tracks[0];
      var occluded = track.occluded || [];
      for (var abs = fromAbs; abs < toAbs; abs++) {
        var idx = positionIndex(result, abs);
        if (idx < 0) continue;
        if (occluded[idx]) {
          stats.occludedCount++;
          if (stats.firstOccludedFrame === null) stats.firstOccludedFrame = abs;
        } else if (isJumpAt(result, idx, sourceWidth, sourceHeight)) {
          stats.jumpCount++;
          if (stats.firstJumpFrame === null) stats.firstJumpFrame = abs;
        }
        if (manualMap && manualMap[abs]) {
          stats.manualCount++;
          if (stats.firstManualFrame === null) stats.firstManualFrame = abs;
        }
      }
    }

    if (group.mode !== "transform") {
      /* Count from the exact effective chain track shown on preview (includes customTrack after partial retrack). */
      var chain = buildChainResult(group, allPoints);
      if (chain) {
        var cStart = Number(chain.start_frame) || 0;
        var cEnd = cStart + chain.tracks[0].positions.length;
        var manualMap = chainManualFrameMap(group, allPoints, cStart, cEnd);
        var intervals = chainOwnerIntervals(group, allPoints);
        intervals.forEach(function (iv) {
          scanRange(iv.pointId, chain, Math.max(iv.start, cStart), Math.min(iv.end, cEnd), manualMap);
        });
        return out;
      }
    }

    members.forEach(function (point) {
      if (!point.result || !point.result.tracks || !point.result.tracks[0]) return;
      var len = point.result.tracks[0].positions.length;
      var s = Number(point.result.start_frame) || 0;
      var manualMap = {};
      for (var key in (point.manualFrames || {})) {
        if (Object.prototype.hasOwnProperty.call(point.manualFrames, key) && point.manualFrames[key]) {
          var f = Math.round(Number(key));
          if (f >= s && f < s + len) manualMap[f] = true;
        }
      }
      scanRange(point.id, point.result, s, s + len, manualMap);
    });
    return out;
  }

  function buildGroupResult(group, allPoints) {
    return group.mode === "transform" ? buildTransformResult(group, allPoints) : buildChainResult(group, allPoints);
  }

  function collectGroupProblemMaps(group, allPoints, sourceWidth, sourceHeight) {
    var maps = {occludedMap: {}, jumpMap: {}, manualMap: {}};
    function scan(result, manualMap) {
      if (!result || !result.tracks || !result.tracks[0]) return;
      var track = result.tracks[0];
      var positions = track.positions || [];
      var occluded = track.occluded || [];
      var start = Number(result.start_frame) || 0;
      for (var i = 0; i < positions.length; i++) {
        var abs = start + i;
        if (occluded[i]) maps.occludedMap[abs] = true;
        else if (isJumpAt(result, i, sourceWidth, sourceHeight)) maps.jumpMap[abs] = true;
        if (manualMap && manualMap[abs]) maps.manualMap[abs] = true;
      }
    }

    if (group.mode !== "transform") {
      var chain = buildChainResult(group, allPoints);
      if (chain) {
        var cStart = Number(chain.start_frame) || 0;
        var cEnd = cStart + chain.tracks[0].positions.length;
        scan(chain, chainManualFrameMap(group, allPoints, cStart, cEnd));
        return maps;
      }
    }

    enabledMembers(group, allPoints).forEach(function (point) {
      if (!point.result || !point.result.tracks || !point.result.tracks[0]) return;
      var s = Number(point.result.start_frame) || 0;
      var len = point.result.tracks[0].positions.length;
      var manualMap = {};
      var pm = point.manualFrames || {};
      for (var key in pm) {
        if (Object.prototype.hasOwnProperty.call(pm, key) && pm[key]) {
          var f = Math.round(Number(key));
          if (f >= s && f < s + len) manualMap[f] = true;
        }
      }
      scan(point.result, manualMap);
    });
    return maps;
  }

  function collectProblems(points, groups, sourceWidth, sourceHeight) {
    var occludedMap = {};
    var jumpMap = {};
    var manualMap = {};
    var allFramesMap = {};

    for (var i = 0; i < groups.length; i++) {
      var group = groups[i];
      if (!group.enabled) continue;
      var gm = collectGroupProblemMaps(group, points, sourceWidth, sourceHeight);
      for (var key in gm.occludedMap) if (gm.occludedMap[key]) { occludedMap[key] = true; allFramesMap[key] = true; }
      for (key in gm.jumpMap) if (gm.jumpMap[key]) { jumpMap[key] = true; allFramesMap[key] = true; }
      for (key in gm.manualMap) if (gm.manualMap[key]) { manualMap[key] = true; allFramesMap[key] = true; }
    }

    var frames = Object.keys(allFramesMap).map(Number).sort(function (a, b) { return a - b; });
    return {
      frames: frames,
      problemCount: frames.length,
      occludedCount: Object.keys(occludedMap).length,
      jumpCount: Object.keys(jumpMap).length,
      manualCount: Object.keys(manualMap).length,
      occludedMap: occludedMap,
      jumpMap: jumpMap,
      manualMap: manualMap
    };
  }

  function mergePartialTrack(oldResult, oldManual, partialPayload, trackIndex, anchorFrame, side) {
    anchorFrame = Math.round(Number(anchorFrame));
    var tracks = partialPayload && partialPayload.tracks;
    var newTrack = tracks && (tracks[trackIndex] || tracks[0]);
    if (!newTrack || !newTrack.positions || !newTrack.positions.length || (side !== "forward" && side !== "backward")) return null;

    var newStart = Number(partialPayload.start_frame) || 0;
    var newPositions = newTrack.positions;
    var newOccluded = newTrack.occluded || [];
    var newEnd = newStart + newPositions.length;

    var oldTrack = oldResult && oldResult.tracks && oldResult.tracks[0];
    var oldPositions = oldTrack && oldTrack.positions ? oldTrack.positions : [];
    var oldOccluded = oldTrack && oldTrack.occluded ? oldTrack.occluded : [];
    var oldStart = Number(oldResult && oldResult.start_frame) || 0;
    var start = oldPositions.length ? Math.min(oldStart, newStart) : newStart;
    var end = oldPositions.length ? Math.max(oldStart + oldPositions.length, newEnd) : newEnd;
    if (end <= start || anchorFrame < start || anchorFrame >= end) return null;

    var manual = {};
    for (var key in (oldManual || {})) {
      if (Object.prototype.hasOwnProperty.call(oldManual || {}, key) && oldManual[key]) manual[key] = true;
    }
    manual[anchorFrame] = true;

    var length = end - start;
    var positions = new Array(length);
    var occluded = new Array(length);
    var i, abs;
    for (i = 0; i < length; i++) {
      positions[i] = [0, 0];
      occluded[i] = true;
    }

    for (i = 0; i < oldPositions.length; i++) {
      abs = oldStart + i - start;
      if (oldPositions[i]) positions[abs] = [Number(oldPositions[i][0]) || 0, Number(oldPositions[i][1]) || 0];
      occluded[abs] = !!oldOccluded[i] || !oldPositions[i];
    }

    for (i = 0; i < newPositions.length; i++) {
      abs = newStart + i;
      if (side === "forward" && abs < anchorFrame) continue;
      if (side === "backward" && abs > anchorFrame) continue;
      if (abs !== anchorFrame && oldManual && oldManual[abs]) continue;
      if (!newPositions[i]) continue;
      positions[abs - start] = [Number(newPositions[i][0]) || 0, Number(newPositions[i][1]) || 0];
      occluded[abs - start] = !!newOccluded[i];
    }

    var oldAnchorIndex = anchorFrame - oldStart;
    if (oldAnchorIndex >= 0 && oldAnchorIndex < oldPositions.length && oldPositions[oldAnchorIndex]) {
      positions[anchorFrame - start] = [Number(oldPositions[oldAnchorIndex][0]), Number(oldPositions[oldAnchorIndex][1])];
      occluded[anchorFrame - start] = false;
    } else {
      var newAnchorIndex = anchorFrame - newStart;
      if (newAnchorIndex >= 0 && newAnchorIndex < newPositions.length && newPositions[newAnchorIndex]) {
        positions[anchorFrame - start] = [Number(newPositions[newAnchorIndex][0]), Number(newPositions[newAnchorIndex][1])];
        occluded[anchorFrame - start] = false;
      }
    }

    var result = {};
    for (var resultKey in partialPayload) {
      if (Object.prototype.hasOwnProperty.call(partialPayload, resultKey)) result[resultKey] = partialPayload[resultKey];
    }
    var manualArray = new Array(length);
    for (var mIdx = 0; mIdx < length; mIdx++) manualArray[mIdx] = !!manual[start + mIdx];
    result.start_frame = start;
    result.frame_count = length;
    result.tracks = [{point: 0, positions: positions, occluded: occluded, manual: manualArray}];
    return {result: result, manualFrames: manual};
  }

  global.AIPT_Multi = {
    buildChainSegments: buildChainSegments,
    buildGroupResult: buildGroupResult,
    chainOwnerIntervals: chainOwnerIntervals,
    collectMemberDiagnostics: collectMemberDiagnostics,
    collectProblems: collectProblems,
    isJumpAt: isJumpAt,
    makePointResult: makePointResult,
    mergePartialTrack: mergePartialTrack,
    positionIndex: positionIndex
  };
}(window));
