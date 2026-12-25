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

  function buildGroupResult(group, allPoints) {
    var members = [];
    for (var i = 0; i < allPoints.length; i++) {
      var point = allPoints[i];
      var track = point.result && point.result.tracks && point.result.tracks[0];
      if (point.groupId === group.id && point.enabled && track &&
          track.positions && track.positions.length) {
        members.push({
          start: Number(point.result.start_frame) || 0,
          positions: track.positions,
          occluded: track.occluded || [],
          manual: point.manualFrames || {},
          meta: point.result
        });
      }
    }
    if (!members.length) return null;

    var start = members[0].start;
    var end = members[0].start + members[0].positions.length;
    for (i = 0; i < members.length; i++) {
      start = Math.min(start, members[i].start);
      end = Math.max(end, members[i].start + members[i].positions.length);
    }

    var length = Math.max(0, end - start);
    var positions = new Array(length);
    var occluded = new Array(length);
    var manual = new Array(length);
    for (var frameOffset = 0; frameOffset < length; frameOffset++) {
      var absoluteFrame = start + frameOffset;
      var x = 0;
      var y = 0;
      var visibleCount = 0;
      var manualValue = false;
      for (i = 0; i < members.length; i++) {
        var member = members[i];
        var index = absoluteFrame - member.start;
        if (index < 0 || index >= member.positions.length || member.occluded[index]) continue;
        x += member.positions[index][0];
        y += member.positions[index][1];
        visibleCount++;
        if (member.manual[absoluteFrame]) manualValue = true;
      }
      occluded[frameOffset] = visibleCount === 0;
      manual[frameOffset] = manualValue;
      positions[frameOffset] = visibleCount ? [x / visibleCount, y / visibleCount] : [0, 0];
    }

    var result = {};
    for (var key in members[0].meta) {
      if (Object.prototype.hasOwnProperty.call(members[0].meta, key)) result[key] = members[0].meta[key];
    }
    result.start_frame = start;
    result.frame_count = length;
    result.tracks = [{point: 0, positions: positions, occluded: occluded, manual: manual}];
    return result;
  }

  function collectProblems(points, groups, sourceWidth, sourceHeight) {
    var occludedMap = {};
    var jumpMap = {};
    var manualMap = {};
    var allFramesMap = {};
    var groupEnabled = {};
    for (var i = 0; i < groups.length; i++) groupEnabled[groups[i].id] = groups[i].enabled;

    for (i = 0; i < points.length; i++) {
      var point = points[i];
      if (!groupEnabled[point.groupId] || !point.enabled || !point.result) continue;
      var result = point.result;
      var track = result.tracks[0];
      var positions = track && track.positions;
      if (!positions) continue;
      var occluded = track.occluded || [];
      var start = Number(result.start_frame) || 0;
      for (var index = 0; index < positions.length; index++) {
        var absoluteFrame = start + index;
        if (occluded[index]) {
          occludedMap[absoluteFrame] = true;
          allFramesMap[absoluteFrame] = true;
        } else if (isJumpAt(result, index, sourceWidth, sourceHeight)) {
          jumpMap[absoluteFrame] = true;
          allFramesMap[absoluteFrame] = true;
        }
      }
      var manual = point.manualFrames || {};
      for (var frameKey in manual) {
        if (Object.prototype.hasOwnProperty.call(manual, frameKey) && manual[frameKey]) {
          manualMap[frameKey] = true;
        }
      }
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

  global.AIPT_Multi = {
    buildGroupResult: buildGroupResult,
    collectProblems: collectProblems,
    isJumpAt: isJumpAt,
    makePointResult: makePointResult,
    positionIndex: positionIndex
  };
}(window));
