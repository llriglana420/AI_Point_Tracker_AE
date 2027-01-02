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
    if (track.drift && track.drift[index]) return true;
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
    var len = track.positions.length;
    var groupManual = group.manualPositions || {};
    var manualRot = group.manualRotations || {};
    var manualScale = group.manualScales || {};
    var manualArr = track.manual ? track.manual.slice() : track.positions.map(function () { return false; });
    var driftArr = track.drift ? track.drift.slice() : null;
    var mOff, manualKey;
    for (manualKey in groupManual) {
      if (!Object.prototype.hasOwnProperty.call(groupManual, manualKey) || !groupManual[manualKey]) continue;
      mOff = Math.round(Number(manualKey)) - start;
      if (mOff >= 0 && mOff < len) {
        track.positions[mOff] = [Number(groupManual[manualKey][0]), Number(groupManual[manualKey][1])];
        track.occluded[mOff] = false;
        manualArr[mOff] = true;
        if (driftArr) driftArr[mOff] = false;
      }
    }
    /* Manual Rotation / Scale corrections sit on top of model / twoPoint / smoothed channels.
       If the group has no computed R/S channel, a sparse array (null on non-manual frames)
       keeps keys ONLY on manually corrected frames for Null export and Apply to layer. */
    var rotArr = null, scaleArr = null, hasRot = false, hasScale = false;
    for (manualKey in manualRot) {
      if (!Object.prototype.hasOwnProperty.call(manualRot, manualKey)) continue;
      mOff = Math.round(Number(manualKey)) - start;
      if (mOff >= 0 && mOff < len && manualRot[manualKey] !== null && isFinite(Number(manualRot[manualKey]))) {
        if (!rotArr) {
          rotArr = new Array(len);
          for (var r0 = 0; r0 < len; r0++) rotArr[r0] = (result.rotation && result.rotation[r0] !== undefined) ? result.rotation[r0] : null;
        }
        hasRot = true;
        rotArr[mOff] = Math.round(Number(manualRot[manualKey]) * 100) / 100;
        manualArr[mOff] = true;
      }
    }
    for (manualKey in manualScale) {
      if (!Object.prototype.hasOwnProperty.call(manualScale, manualKey) || !manualScale[manualKey]) continue;
      mOff = Math.round(Number(manualKey)) - start;
      var msVal = manualScale[manualKey];
      if (mOff >= 0 && mOff < len) {
        var sx, sy;
        if (typeof msVal === "number") { sx = sy = Number(msVal); }
        else if (msVal.length >= 2) { sx = Number(msVal[0]); sy = Number(msVal[1]); }
        else continue;
        if (!isFinite(sx) || !isFinite(sy)) continue;
        if (!scaleArr) {
          scaleArr = new Array(len);
          for (var s0 = 0; s0 < len; s0++) scaleArr[s0] = (result.scale && result.scale[s0]) ? [Number(result.scale[s0][0]), Number(result.scale[s0][1])] : null;
        }
        hasScale = true;
        scaleArr[mOff] = [Math.round(sx * 10) / 10, Math.round(sy * 10) / 10];
        manualArr[mOff] = true;
      }
    }
    if (hasRot) result.rotation = rotArr;
    if (hasScale) result.scale = scaleArr;
    track.manual = manualArr;
    if (driftArr) track.drift = driftArr;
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
        occluded: group.customTrack.tracks[0].occluded.slice(),
        manual: group.customTrack.tracks[0].manual ? group.customTrack.tracks[0].manual.slice() : group.customTrack.tracks[0].positions.map(function () { return false; }),
        drift: group.customTrack.tracks[0].drift ? group.customTrack.tracks[0].drift.slice() : null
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
    var drift = new Array(length);
    for (var off = 0; off < length; off++) {
      var abs = start + off;
      var pinned = anchorMap[abs];
      drift[off] = false;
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
      if (owner && owner.result && owner.result.tracks && owner.result.tracks[0]) {
        var oIdx = positionIndex(owner.result, abs);
        var oTrack = owner.result.tracks[0];
        if (oIdx >= 0 && oTrack.positions[oIdx]) {
          chosen = {pos: oTrack.positions[oIdx], occ: !!oTrack.occluded[oIdx], man: !!(owner.manualFrames && owner.manualFrames[abs]), drf: !!(oTrack.drift && oTrack.drift[oIdx])};
        }
      }
      if (!chosen) {
        for (i = 0; i < members.length; i++) {
          var mIdx = positionIndex(members[i].result, abs);
          var mTrack = members[i].result.tracks[0];
          if (mIdx >= 0 && mTrack.positions[mIdx] && !mTrack.occluded[mIdx]) {
            chosen = {pos: mTrack.positions[mIdx], occ: false, man: !!(members[i].manualFrames && members[i].manualFrames[abs]), drf: !!(mTrack.drift && mTrack.drift[mIdx])};
            break;
          }
        }
      }
      if (chosen) {
        positions[off] = [Number(chosen.pos[0]), Number(chosen.pos[1])];
        occluded[off] = chosen.occ;
        manual[off] = chosen.man;
        drift[off] = !!chosen.drf;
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
    /* Guided reanchor (Track Center Append analog): a chain anchor with reanchorOffset=true
       continues the path with its local motion, offsetting the whole segment so there is no
       position jump at handoff from the previous segment. */
    var reanchorInfo = [];
    for (var ai = 1; ai < anchors.length; ai++) {
      var anch = anchors[ai];
      if (!anch.reanchorOffset) continue;
      var faOff = anch.frame - start;
      if (faOff < 1 || faOff >= length) continue;
      var prev1 = positions[faOff - 1];
      var prev0 = faOff >= 2 ? positions[faOff - 2] : prev1;
      var rawStart = positions[faOff];
      if (!prev1 || !prev0 || !rawStart) continue;
      var vx = prev1[0] - prev0[0], vy = prev1[1] - prev0[1];
      var targetX = prev1[0] + vx, targetY = prev1[1] + vy;
      var dx = Math.round((targetX - rawStart[0]) * 100) / 100;
      var dy = Math.round((targetY - rawStart[1]) * 100) / 100;
      var segEndFrame = (ai + 1 < anchors.length) ? anchors[ai + 1].frame : end;
      var endOff = Math.min(length, segEndFrame - start);
      for (var so = faOff; so < endOff; so++) {
        if (positions[so]) positions[so] = [Math.round((positions[so][0] + dx) * 100) / 100, Math.round((positions[so][1] + dy) * 100) / 100];
      }
      reanchorInfo.push({pointId: anch.id, frame: anch.frame, dx: dx, dy: dy});
    }
    result.start_frame = start;
    result.frame_count = length;
    result.tracks = [{point: 0, positions: positions, occluded: occluded, manual: manual, drift: drift}];
    if (reanchorInfo.length) result.reanchorOffsets = reanchorInfo;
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
    var hasCustom = !!(group.customTrack && group.customTrack.tracks && group.customTrack.tracks[0]);
    if (!withResults.length && !hasCustom) return [];
    var start = withResults.length ? (Number(withResults[0].result.start_frame) || 0) : (Number(group.customTrack.start_frame) || 0);
    var end = withResults.length ? start + withResults[0].result.tracks[0].positions.length : start + group.customTrack.tracks[0].positions.length;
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
    if (!anchors.length) return [];
    var intervals = [];
    for (var a = 0; a < anchors.length; a++) {
      var from = a === 0 ? start : Math.max(start, anchors[a].frame);
      var to = a === anchors.length - 1 ? end : Math.min(end, anchors[a + 1].frame);
      if (from < to) intervals.push({pointId: anchors[a].id, start: from, end: to});
    }
    return intervals;
  }

  function pointDiagnosticAccumulator() {
    return {
      occludedCount: 0, jumpCount: 0, manualCount: 0,
      firstOccludedFrame: null, firstJumpFrame: null, firstManualFrame: null,
      occludedFrames: [], jumpFrames: [], manualFrameList: []
    };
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
    addKeys(group.manualRotations);
    addKeys(group.manualScales);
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
          stats.occludedFrames.push(abs);
          if (stats.firstOccludedFrame === null) stats.firstOccludedFrame = abs;
        } else if (isJumpAt(result, idx, sourceWidth, sourceHeight)) {
          stats.jumpCount++;
          stats.jumpFrames.push(abs);
          if (stats.firstJumpFrame === null) stats.firstJumpFrame = abs;
        }
        if (manualMap && manualMap[abs]) {
          stats.manualCount++;
          stats.manualFrameList.push(abs);
          if (stats.firstManualFrame === null) stats.firstManualFrame = abs;
        }
      }
    }

    if (!group.mode || group.mode === "chain") {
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

  function cloneGroupResult(result) {
    if (!result) return null;
    var copy = {};
    for (var key in result) {
      if (Object.prototype.hasOwnProperty.call(result, key)) copy[key] = result[key];
    }
    var track = result.tracks && result.tracks[0] ? result.tracks[0] : {positions: [], occluded: [], manual: []};
    copy.tracks = [{
      point: track.point || 0,
      positions: (track.positions || []).map(function (p) { return p ? [Number(p[0]), Number(p[1])] : p; }),
      occluded: (track.occluded || []).slice(),
      manual: (track.manual || []).slice()
    }];
    copy.rotation = (result.rotation || []).slice();
    copy.scale = (result.scale || []).map(function (s) { return s ? [Number(s[0]), Number(s[1])] : s; });
    return copy;
  }

  function samplePointAt(point, absFrame) {
    var idx = positionIndex(point.result, absFrame);
    var track = point.result && point.result.tracks ? point.result.tracks[0] : null;
    var occ = !track || !track.occluded ? false : !!track.occluded[idx];
    if (idx >= 0 && track.positions[idx] && !occ) {
      return {pos: [Number(track.positions[idx][0]), Number(track.positions[idx][1])], valid: true};
    }
    return {pos: [Number(point.x), Number(point.y)], valid: false};
  }

  /* Two-point mode (analog of Use Point 2): position from P1 (or P2), rotation from vector P2-P1 relative to reference. */
  function buildTwoPointResult(group, allPoints) {
    var members = enabledMembers(group, allPoints).filter(function (point) {
      return point.result && point.result.tracks && point.result.tracks[0] &&
        point.result.tracks[0].positions && point.result.tracks[0].positions.length;
    });
    if (!members.length) return null;

    var p1 = null;
    var p2 = null;
    for (var i = 0; i < members.length; i++) {
      if (members[i].id === group.point1Id) { p1 = members[i]; break; }
    }
    if (!p1) p1 = members[0];
    for (i = 0; i < members.length; i++) {
      if (members[i].id === group.point2Id && members[i] !== p1) { p2 = members[i]; break; }
    }
    if (!p2) {
      for (i = 0; i < members.length; i++) if (members[i] !== p1) { p2 = members[i]; break; }
    }

    var start = Number(p1.result.start_frame) || 0;
    var end = start + p1.result.tracks[0].positions.length;
    for (i = 0; i < members.length; i++) {
      var s = Number(members[i].result.start_frame) || 0;
      var e = s + members[i].result.tracks[0].positions.length;
      if (s < start) start = s;
      if (e > end) end = e;
    }

    var length = end - start;
    var positions = new Array(length);
    var occluded = new Array(length);
    var manual = new Array(length);
    var rotation = new Array(length);
    var scale = new Array(length);

    var refFrame = typeof group.referenceFrame === "number" ? Math.round(group.referenceFrame) : p1.frame;
    if (refFrame < start) refFrame = start;
    if (refFrame >= end) refFrame = end - 1;
    var anchorKey = group.nullAnchor === "p2" && p2 ? "p2" : "p1";

    var ref1 = samplePointAt(p1, refFrame).pos;
    var ref2 = p2 ? samplePointAt(p2, refFrame).pos : null;
    var refAngle = 0;
    var refDist = 0;
    if (p2 && ref2) {
      var rvx = ref2[0] - ref1[0], rvy = ref2[1] - ref1[1];
      refAngle = Math.atan2(rvy, rvx);
      refDist = Math.sqrt(rvx * rvx + rvy * rvy);
    }

    var prevDeg = null;
    for (var off = 0; off < length; off++) {
      var abs = start + off;
      var idx1 = abs - (Number(p1.result.start_frame) || 0);
      var t1 = p1.result.tracks[0];
      var pos1 = idx1 >= 0 && idx1 < t1.positions.length && t1.positions[idx1] ? t1.positions[idx1] : null;
      var occ1 = pos1 ? !!t1.occluded[idx1] : true;
      var pos2 = null, occ2 = true, man2 = false;
      if (p2) {
        var idx2 = abs - (Number(p2.result.start_frame) || 0);
        var t2 = p2.result.tracks[0];
        pos2 = idx2 >= 0 && idx2 < t2.positions.length && t2.positions[idx2] ? t2.positions[idx2] : null;
        occ2 = pos2 ? !!t2.occluded[idx2] : true;
        man2 = !!(p2.manualFrames && p2.manualFrames[abs]);
      }

      var man1 = !!(p1.manualFrames && p1.manualFrames[abs]);
      manual[off] = man1 || man2;
      if (anchorKey === "p2") {
        positions[off] = pos2 ? [Number(pos2[0]), Number(pos2[1])] : [0, 0];
        occluded[off] = !pos2 || occ2;
      } else {
        positions[off] = pos1 ? [Number(pos1[0]), Number(pos1[1])] : [0, 0];
        occluded[off] = !pos1 || occ1;
      }

      rotation[off] = null;
      scale[off] = null;
      if (p2 && pos1 && pos2 && !occ1 && !occ2) {
        var dx = Number(pos2[0]) - Number(pos1[0]);
        var dy = Number(pos2[1]) - Number(pos1[1]);
        var rawDeg = (Math.atan2(dy, dx) - refAngle) * 180 / Math.PI;
        while (rawDeg > 180) rawDeg -= 360;
        while (rawDeg <= -180) rawDeg += 360;
        if (prevDeg !== null) {
          while (rawDeg - prevDeg > 180) rawDeg -= 360;
          while (rawDeg - prevDeg < -180) rawDeg += 360;
        }
        if (abs === refFrame) rawDeg = 0;
        prevDeg = rawDeg;
        rotation[off] = rawDeg;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (refDist > 1e-3) scale[off] = [dist / refDist * 100, dist / refDist * 100];
      }
    }

    var result = {};
    for (var key in p1.result) {
      if (Object.prototype.hasOwnProperty.call(p1.result, key)) result[key] = p1.result[key];
    }
    result.start_frame = start;
    result.frame_count = length;
    result.tracks = [{point: 0, positions: positions, occluded: occluded, manual: manual}];
    result.rotation = rotation;
    result.scale = scale;
    return result;
  }

  /* Hidden/occluded frame filling: "skip" (unchanged flags), "hold" (last visible), "interpolate" (Lagrange curve gap fill),
     "model" (keep raw model positions). Occlusion flags are preserved so diagnostics and Opacity keys still know hidden frames. */
  function applyWhenHidden(result, mode) {
    if (!result) return result;
    if (mode !== "interpolate") return result;
    var copy = cloneGroupResult(result);
    var positions = copy.tracks[0].positions;
    var occluded = copy.tracks[0].occluded;
    var n = positions.length;
    var visible = [];
    for (var i = 0; i < n; i++) if (!occluded[i] && positions[i]) visible.push(i);
    if (!visible.length) return result;

    for (i = 0; i < n; i++) {
      if (!occluded[i] && positions[i]) continue;
      var before = -1, after = -1, vBefore = -1, vAfter = -1;
      for (var v = 0; v < visible.length; v++) {
        if (visible[v] < i) { before = visible[v]; vBefore = v; }
        if (visible[v] > i) { after = visible[v]; vAfter = v; break; }
      }
      {
        if (before >= 0 && after >= 0) {
          var candIdx = [vBefore > 0 ? visible[vBefore - 1] : -1, before, after, vAfter < visible.length - 1 ? visible[vAfter + 1] : -1];
          var ax = [];
          for (var q = 0; q < candIdx.length; q++) if (candIdx[q] >= 0 && ax.indexOf(candIdx[q]) === -1) ax.push(candIdx[q]);
          var m = ax.length;
          var px = 0, py = 0;
          for (var a = 0; a < m; a++) {
            var w = 1, ap = positions[ax[a]];
            for (var b = 0; b < m; b++) if (b !== a) w *= (i - ax[b]) / (ax[a] - ax[b]);
            px += w * ap[0]; py += w * ap[1];
          }
          var lt = (i - before) / (after - before);
          var pA = positions[before], pB = positions[after];
          var linx = pA[0] + (pB[0] - pA[0]) * lt, liny = pA[1] + (pB[1] - pA[1]) * lt;
          var chord = Math.sqrt((pB[0] - pA[0]) * (pB[0] - pA[0]) + (pB[1] - pA[1]) * (pB[1] - pA[1]));
          var ddx = px - linx, ddy = py - liny, ddist = Math.sqrt(ddx * ddx + ddy * ddy);
          if (ddist > chord && ddist > 1e-6) { px = linx + ddx / ddist * chord; py = liny + ddy / ddist * chord; }
          positions[i] = [px, py];
        } else {
          var fallbackIdx = before >= 0 ? before : after;
          positions[i] = [positions[fallbackIdx][0], positions[fallbackIdx][1]];
        }
      }
    }
    function fillChannel(arr, interpolate, isVector) {
      if (!arr || arr.length !== n) return;
      var present = [];
      function hasVal(i) {
        if (!arr[i]) return false;
        return isVector ? true : (arr[i] !== null && arr[i] !== undefined && isFinite(Number(arr[i])));
      }
      for (var v = 0; v < n; v++) if (hasVal(v)) present.push(v);
      if (!present.length) return;
      for (var i = 0; i < n; i++) {
        if (hasVal(i)) continue;
        var before = -1, after = -1;
        for (var k = 0; k < present.length; k++) {
          if (present[k] < i) before = present[k];
          if (present[k] > i) { after = present[k]; break; }
        }
        if (!interpolate || (before >= 0 && after < 0) || before < 0) {
          var refIdx = before >= 0 ? before : present[0];
          arr[i] = isVector ? [arr[refIdx][0], arr[refIdx][1]] : arr[refIdx];
        } else if (after >= 0) {
          var t = (i - before) / (after - before);
          if (isVector) {
            arr[i] = [
              Number(arr[before][0]) + (Number(arr[after][0]) - Number(arr[before][0])) * t,
              Number(arr[before][1]) + (Number(arr[after][1]) - Number(arr[before][1])) * t
            ];
          } else {
            var aAng = Number(arr[before]), bAng = Number(arr[after]);
            var delta = bAng - aAng;
            while (delta > 180) delta -= 360;
            while (delta < -180) delta += 360;
            arr[i] = aAng + delta * t;
          }
        }
      }
    }
    fillChannel(copy.rotation, true, false);
    fillChannel(copy.scale, true, true);
    return copy;
  }

  /* Gaussian-weighted symmetric smoothing. Manual edits, chain anchors (marked manual) and optionally the
     leading radius frames are never moved; they still participate as fixed reference samples in the window. */
  function smoothTrackResult(result, opts) {
    if (!result || !result.tracks || !result.tracks[0]) return result;
    opts = opts || {};
    var radius = Math.round(Number(opts.radius) || 5);
    if (radius < 1) radius = 1;
    if (radius > 60) radius = 60;
    var sigma = Math.max(0.8, radius / 2);
    var doPosition = opts.position !== false;
    var doRotation = !!opts.rotation;
    var doScale = !!opts.scale;
    var includeStart = !!opts.includeStart;

    var copy = cloneGroupResult(result);
    var positions = copy.tracks[0].positions;
    var occluded = copy.tracks[0].occluded;
    var manual = copy.tracks[0].manual;
    var rotation = copy.rotation || [];
    var scale = copy.scale || [];
    var n = positions.length;

    var protectedFrames = new Array(n);
    for (var i = 0; i < n; i++) {
      protectedFrames[i] = !!manual[i] || (!includeStart && i < radius);
    }

    function weightsAround(center, hasValue) {
      var ws = [], total = 0;
      var from = Math.max(0, center - radius), to = Math.min(n - 1, center + radius);
      for (var j = from; j <= to; j++) {
        if (!hasValue(j)) continue;
        var d = j - center;
        var w = Math.exp(-(d * d) / (2 * sigma * sigma));
        ws.push([j, w]);
        total += w;
      }
      return total > 0 ? {ws: ws, total: total} : null;
    }

    for (i = 0; i < n; i++) {
      if (doPosition && !protectedFrames[i] && !occluded[i] && positions[i]) {
        var wpos = weightsAround(i, function (j) { return !occluded[j] && !!positions[j]; });
        if (wpos) {
          var sx = 0, sy = 0;
          for (var k = 0; k < wpos.ws.length; k++) {
            var idx = wpos.ws[k][0], w = wpos.ws[k][1];
            sx += positions[idx][0] * w; sy += positions[idx][1] * w;
          }
          copy.tracks[0].positions[i] = [sx / wpos.total, sy / wpos.total];
        }
      }
      if (doRotation && rotation.length === n && !protectedFrames[i] && rotation[i] !== null && rotation[i] !== undefined) {
        var wrot = weightsAround(i, function (j) { return rotation[j] !== null && rotation[j] !== undefined; });
        if (wrot) {
          var sr = 0;
          for (var r = 0; r < wrot.ws.length; r++) sr += Number(rotation[wrot.ws[r][0]]) * wrot.ws[r][1];
          copy.rotation[i] = sr / wrot.total;
        }
      }
      if (doScale && scale.length === n && !protectedFrames[i] && scale[i]) {
        var wsc = weightsAround(i, function (j) { return !!scale[j]; });
        if (wsc) {
          var ssx = 0, ssy = 0;
          for (var s = 0; s < wsc.ws.length; s++) {
            ssx += Number(scale[wsc.ws[s][0]][0]) * wsc.ws[s][1];
            ssy += Number(scale[wsc.ws[s][0]][1]) * wsc.ws[s][1];
          }
          copy.scale[i] = [ssx / wsc.total, ssy / wsc.total];
        }
      }
    }
    copy.smoothed = true;
    return copy;
  }

  function buildBaseGroupResult(group, allPoints) {
    if (group.mode === "twoPoint") return buildTwoPointResult(group, allPoints);
    if (group.mode === "transform") return buildTransformResult(group, allPoints);
    return buildChainResult(group, allPoints);
  }

  function smoothGroupTrack(group, allPoints, opts) {
    var base = buildBaseGroupResult(group, allPoints);
    if (!base) return null;
    base = applyGroupManualOverrides(group, base);
    if (!group.smoothHistory) group.smoothHistory = [];
    group.smoothHistory.push(cloneGroupResult(group.smoothedResult));
    if (group.smoothHistory.length > 8) group.smoothHistory.shift();
    group.smoothedResult = smoothTrackResult(base, opts || {});
    return group.smoothedResult;
  }

  function undoSmoothGroup(group) {
    if (!group.smoothHistory || !group.smoothHistory.length) return false;
    var previous = group.smoothHistory.pop();
    group.smoothedResult = previous ? cloneGroupResult(previous) : null;
    return true;
  }

  /* ETA tracker over a sliding 15-second window of overall progress fractions (0..1).
     Returns remaining seconds or null while there is not enough measurement data. */
  function createEtaTracker() {
    return {samples: []};
  }

  function updateEtaTracker(tracker, fraction, nowMs) {
    if (!tracker) return null;
    fraction = Math.max(0, Math.min(1, Number(fraction) || 0));
    nowMs = Number(nowMs) || 0;
    var samples = tracker.samples || (tracker.samples = []);
    var last = samples[samples.length - 1];
    if (!last || nowMs - last.t >= 150 || fraction > last.f) {
      samples.push({t: nowMs, f: fraction});
    } else {
      samples[samples.length - 1] = {t: nowMs, f: Math.max(fraction, last.f)};
    }
    var cutoff = nowMs - 15000;
    while (samples.length > 2 && samples[1].t >= cutoff) samples.shift();
    if (fraction >= 0.999) return 0;
    if (fraction <= 0.001 || samples.length < 2) return null;
    var first = samples[0];
    var dt = (samples[samples.length - 1].t - first.t) / 1000;
    var df = fraction - first.f;
    if (dt < 0.5 || df <= 0.0005) return null;
    var rate = df / dt;
    var remaining = (1 - fraction) / rate;
    if (!isFinite(remaining) || remaining < 0 || remaining > 7200) return null;
    return Math.max(1, Math.round(remaining));
  }

  function applyTrackOffset(result, offset) {
    if (!result || !result.tracks || !result.tracks[0] || !offset) return result;
    var ox = Number(offset.x) || 0, oy = Number(offset.y) || 0;
    if (!ox && !oy) return result;
    var track = result.tracks[0];
    var positions = track.positions || [];
    for (var i = 0; i < positions.length; i++) {
      if (positions[i]) positions[i] = [positions[i][0] + ox, positions[i][1] + oy];
    }
    return result;
  }

  function buildRawModelResult(group, allPoints) {
    if (!group) return null;
    var clean = {};
    for (var k in group) if (Object.prototype.hasOwnProperty.call(group, k)) clean[k] = group[k];
    clean.manualPositions = {};
    clean.manualRotations = {};
    clean.manualScales = {};
    clean.smoothedResult = null;
    clean.trackOffset = null;
    var cleanPoints = (allPoints || []).map(function (p) {
      return (p && p.reanchorOffset) ? Object.assign({}, p, {reanchorOffset: false}) : p;
    });
    return buildBaseGroupResult(clean, cleanPoints);
  }

  function buildGroupResult(group, allPoints) {
    var result = group.smoothedResult ? cloneGroupResult(group.smoothedResult) : buildBaseGroupResult(group, allPoints);
    if (!result) return null;
    result = applyGroupManualOverrides(group, result);
    result = applyTrackOffset(result, group.trackOffset);
    result = applyWhenHidden(result, group.whenHidden || "model");
    return result;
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

    if (!group.mode || group.mode === "chain") {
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
      var pm = {};
      [point.manualFrames, group.manualPositions, group.manualRotations, group.manualScales].forEach(function (src) {
        for (var sk in (src || {})) if (Object.prototype.hasOwnProperty.call(src, sk) && src[sk]) pm[sk] = true;
      });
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
    var oldDrift = oldTrack && oldTrack.drift ? oldTrack.drift : [];
    var newDrift = newTrack.drift || [];
    var driftArr = new Array(length);
    var i, abs;
    for (i = 0; i < length; i++) {
      positions[i] = [0, 0];
      occluded[i] = true;
      driftArr[i] = false;
    }

    for (i = 0; i < oldPositions.length; i++) {
      abs = oldStart + i - start;
      if (oldPositions[i]) positions[abs] = [Number(oldPositions[i][0]) || 0, Number(oldPositions[i][1]) || 0];
      occluded[abs] = !!oldOccluded[i] || !oldPositions[i];
      driftArr[abs] = !!oldDrift[i];
    }

    for (i = 0; i < newPositions.length; i++) {
      abs = newStart + i;
      if (side === "forward" && abs < anchorFrame) continue;
      if (side === "backward" && abs > anchorFrame) continue;
      if (abs !== anchorFrame && oldManual && oldManual[abs]) continue;
      if (!newPositions[i]) continue;
      positions[abs - start] = [Number(newPositions[i][0]) || 0, Number(newPositions[i][1]) || 0];
      occluded[abs - start] = !!newOccluded[i];
      driftArr[abs - start] = !!newDrift[i];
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
    for (var aIdx = 0; aIdx < length; aIdx++) if (manual[start + aIdx]) driftArr[aIdx] = false;
    driftArr[anchorFrame - start] = false;
    result.tracks = [{point: 0, positions: positions, occluded: occluded, manual: manualArray, drift: driftArr}];
    return {result: result, manualFrames: manual};
  }

  /* Pure planning for scene-cut aware tracking. Cut frame C means: frame C-1 is old shot, frame C is new shot. */
  function planCutIntervals(direction, queryFrame, trimStart, trimEnd, cuts) {
    var sortedCuts = (cuts || []).map(Number).filter(function (c) {
      return isFinite(c) && c > trimStart && c < trimEnd;
    }).sort(function (a, b) { return a - b; });
    queryFrame = Math.round(Number(queryFrame));
    var intervals = [];
    var i;
    if (direction === "backward") {
      var backCuts = [];
      for (i = 0; i < sortedCuts.length; i++) {
        var bc = sortedCuts[i];
        if (bc > trimStart && bc <= queryFrame) backCuts.push(bc);
      }
      backCuts.sort(function (a, b) { return b - a; });
      var prevFrom = queryFrame + 1; // exclusive upper bound
      for (i = 0; i < backCuts.length; i++) {
        var bound = backCuts[i];
        intervals.push({
          anchorFrame: prevFrom - 1,
          trimStart: bound,
          trimEnd: prevFrom,
          pieceFrom: bound,
          pieceToExclusive: prevFrom,
          cutBoundary: bound,
          nextAnchorFrame: bound - 1,
          refFrame: bound
        });
        prevFrom = bound; // next interval ends at bound (exclusive)
      }
      var lastAnchor = prevFrom - 1;
      intervals.push({
        anchorFrame: lastAnchor,
        trimStart: trimStart,
        trimEnd: prevFrom,
        pieceFrom: trimStart,
        pieceToExclusive: prevFrom,
        cutBoundary: null,
        nextAnchorFrame: null,
        refFrame: null
      });
      return intervals;
    }

    var fwdCuts = [];
    for (i = 0; i < sortedCuts.length; i++) {
      var fc = sortedCuts[i];
      if (fc > queryFrame && fc < trimEnd) fwdCuts.push(fc);
    }
    var cur = queryFrame;
    for (i = 0; i < fwdCuts.length; i++) {
      var c = fwdCuts[i];
      intervals.push({
        anchorFrame: cur,
        trimStart: cur,
        trimEnd: c,
        pieceFrom: cur,
        pieceToExclusive: c,
        cutBoundary: c,
        nextAnchorFrame: c,
        refFrame: c - 1
      });
      cur = c;
    }
    intervals.push({
      anchorFrame: cur,
      trimStart: cur,
      trimEnd: trimEnd,
      pieceFrom: cur,
      pieceToExclusive: trimEnd,
      cutBoundary: null,
      nextAnchorFrame: null,
      refFrame: null
    });
    return intervals;
  }

  function assembleCutTrack(trimStart, trimEnd, pieces, anchorPins) {
    trimStart = Math.round(Number(trimStart));
    trimEnd = Math.round(Number(trimEnd));
    var length = Math.max(0, trimEnd - trimStart);
    var positions = new Array(length);
    var occluded = new Array(length);
    var manual = new Array(length);
    for (var i = 0; i < length; i++) {
      positions[i] = [0, 0];
      occluded[i] = true;
      manual[i] = false;
    }
    var sorted = (pieces || []).slice().sort(function (a, b) { return a.from - b.from; });
    for (var p = 0; p < sorted.length; p++) {
      var piece = sorted[p];
      for (var f = piece.from; f < piece.toExclusive; f++) {
        var idx = f - piece.from;
        if (idx < 0 || idx >= piece.positions.length || !piece.positions[idx]) continue;
        var off = f - trimStart;
        if (off < 0 || off >= length) continue;
        positions[off] = [Number(piece.positions[idx][0]), Number(piece.positions[idx][1])];
        occluded[off] = !!(piece.occluded && piece.occluded[idx]);
        manual[off] = false;
      }
    }
    (anchorPins || []).forEach(function (pin) {
      var offPin = Math.round(Number(pin.frame)) - trimStart;
      if (offPin >= 0 && offPin < length) {
        positions[offPin] = [Number(pin.x), Number(pin.y)];
        occluded[offPin] = false;
        manual[offPin] = pin.manual !== false;
      }
    });
    return {start_frame: trimStart, frame_count: length, positions: positions, occluded: occluded, manual: manual};
  }

  global.AIPT_Multi = {
    applyWhenHidden: applyWhenHidden,
    assembleCutTrack: assembleCutTrack,
    planCutIntervals: planCutIntervals,
    buildChainSegments: buildChainSegments,
    buildBaseGroupResult: buildBaseGroupResult,
    buildRawModelResult: buildRawModelResult,
    applyTrackOffset: applyTrackOffset,
    buildGroupResult: buildGroupResult,
    buildTwoPointResult: buildTwoPointResult,
    chainOwnerIntervals: chainOwnerIntervals,
    collectMemberDiagnostics: collectMemberDiagnostics,
    collectProblems: collectProblems,
    createEtaTracker: createEtaTracker,
    isJumpAt: isJumpAt,
    makePointResult: makePointResult,
    mergePartialTrack: mergePartialTrack,
    positionIndex: positionIndex,
    smoothGroupTrack: smoothGroupTrack,
    smoothTrackResult: smoothTrackResult,
    undoSmoothGroup: undoSmoothGroup,
    updateEtaTracker: updateEtaTracker
  };
}(window));
