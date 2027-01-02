/* OpenTrack — After Effects ExtendScript (ES3-compatible). */

var AIPT_currentLanguage = "ru";
var AIPT_MESSAGES = {
    ru: {
        selectOneVideo: "Выделите один файловый видеослой в активной композиции.",
        openComp: "Откройте композицию и выделите видеослой.",
        missingSource: "Файл исходника недоступен. Переподключите footage.",
        sequencePattern: "Имя секвенции должно содержать номер кадра, например shot_0001.exr или shot_[0001-0376].exr.",
        timeRemap: "Time Remap пока не поддерживается. Отключите его для этого слоя.",
        reverseStretch: "Обратный Time Stretch пока не поддерживается.",
        emptyRange: "Диапазон слоя не содержит доступных кадров исходника.",
        resultFileMissing: "Файл результата не найден: ",
        resultRead: "Не удалось прочитать файл результата.",
        compChanged: "Композиция с отслеживаемым слоем не найдена в проекте. Проверьте, что слой и композиция не удалены, и обновите футаж.",
        layerChanged: "Исходный слой изменился. Обновите панель и повторите трекинг.",
        noTracks: "В JSON отсутствуют треки.",
        sizeMismatch: "Размер результата не совпадает с текущим исходником.",
        noVisible: "Нет видимых ключей внутри диапазона слоя.",
        noMultiVisible: "Ни у одного объекта нет видимых ключей внутри диапазона слоя.",
        aeRenderBusy: "After Effects уже выполняет рендер. Дождитесь его завершения и повторите трекинг.",
        aeRenderEmpty: "After Effects не выдал кадры PNG.",
        aeNoPngTemplate: "Не найден шаблон выходного модуля с форматом PNG. Создайте его: Правка > Шаблоны > Выходной модуль (Format: PNG). Доступные шаблоны: ",
        aeFrameMismatch: "Отрендерилось не всё количество кадров (получено/ожидалось): ",
        selectTargetLayer: "Выделите в композиции слой (например, Null), на который нужно перенести исправленные ключи.",
        sourceLayerSelected: "Выделен сам исходный видеослой. Для переноса правок выберите другой слой, например Null.",
        importNoLayersSelected: "Выделите в композиции один или несколько слоёв с ключами Position, чтобы импортировать трек.",
        importSourceOnly: "Выделен только исходный видеослой. Выделите слои (например, Null) с ключами Position для импорта.",
        importNoPositionKeys: "У выделенных слоёв нет ключей Position внутри диапазона видимости исходного видео."
    },
    en: {
        selectOneVideo: "Select one file-based video layer in the active composition.",
        openComp: "Open a composition and select a video layer.",
        missingSource: "The source file is unavailable. Relink the footage.",
        sequencePattern: "The sequence name must contain a frame number, for example shot_0001.exr or shot_[0001-0376].exr.",
        timeRemap: "Time Remap is not supported yet. Disable it for this layer.",
        reverseStretch: "Negative Time Stretch is not supported yet.",
        emptyRange: "The layer range contains no available source frames.",
        resultFileMissing: "Tracking result file not found: ",
        resultRead: "Could not read the tracking result file.",
        compChanged: "The tracked layer's composition was not found in the project. Check that the layer and comp still exist, then refresh footage.",
        layerChanged: "The source layer changed. Refresh the panel and run the tracking again.",
        noTracks: "The JSON contains no tracks.",
        sizeMismatch: "The result dimensions do not match the current source.",
        noVisible: "No visible keyframes inside the layer range.",
        noMultiVisible: "No object has visible keyframes inside the layer range.",
        aeRenderBusy: "After Effects is already rendering. Wait for it to finish and run tracking again.",
        aeRenderEmpty: "After Effects produced no PNG frames.",
        aeNoPngTemplate: "No output-module template with PNG format was found. Create one via Edit > Templates > Output Module (Format: PNG). Available templates: ",
        aeFrameMismatch: "Rendered frame count does not match expected (got/expected): ",
        selectTargetLayer: "Select a layer in the composition (for example a Null) to receive the refined keys.",
        sourceLayerSelected: "The tracked source video layer itself is selected. Select another layer, such as a Null, to receive the edits.",
        importNoLayersSelected: "Select one or more layers with Position keyframes in the composition to import a track.",
        importSourceOnly: "Only the tracked source video layer is selected. Select other layers (for example Nulls) with Position keyframes to import.",
        importNoPositionKeys: "The selected layers have no Position keyframes inside the visible range of the source video."
    }
};

function AIPT_setLanguage(language) {
    AIPT_currentLanguage = language === "en" ? "en" : "ru";
}

function AIPT_text(key) {
    var table = AIPT_MESSAGES[AIPT_currentLanguage];
    return table[key] || AIPT_MESSAGES.en[key] || key;
}

function AIPT_stringify(value) {
    var type = typeof value;
    var key;
    var items;
    var i;

    if (value === null || value === undefined) return "null";
    if (type === "number") return isFinite(value) ? String(value) : "null";
    if (type === "boolean") return value ? "true" : "false";
    if (type === "string") {
        return '"' + value.replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\r/g, "\\r")
            .replace(/\n/g, "\\n")
            .replace(/\t/g, "\\t") + '"';
    }
    if (Object.prototype.toString.call(value) === "[object Array]") {
        items = [];
        for (i = 0; i < value.length; i++) items.push(AIPT_stringify(value[i]));
        return "[" + items.join(",") + "]";
    }
    if (type === "object") {
        items = [];
        for (key in value) {
            if (value.hasOwnProperty(key) && typeof value[key] !== "function" && value[key] !== undefined) {
                items.push(AIPT_stringify(String(key)) + ":" + AIPT_stringify(value[key]));
            }
        }
        return "{" + items.join(",") + "}";
    }
    return "null";
}

function AIPT_result(ok, payload) {
    payload = payload || {};
    payload.ok = ok;
    return AIPT_stringify(payload);
}

function AIPT_parse(text) {
    /* Input comes only from the panel and its own local backend output. */
    return eval("(" + text + ")");
}

function AIPT_isVideoLayer(layer) {
    return layer && layer.source && layer.source.file && layer.source.duration > 0;
}

function AIPT_extension(path) {
    var name = String(path).replace(/\\/g, "/");
    var slash = name.lastIndexOf("/");
    var dot = name.lastIndexOf(".");
    return dot > slash ? name.substring(dot + 1).toLowerCase() : "";
}

function AIPT_isSequenceExtension(extension) {
    return extension === "png" || extension === "exr" || extension === "jpg" ||
        extension === "jpeg" || extension === "tif" || extension === "tiff" || extension === "dpx";
}

function AIPT_sequenceDescriptor(path) {
    var value = String(path);
    var range = value.match(/^(.*)\[(\d+)-(\d+)\](.*)(\.[^.\/\\]+)$/);
    if (range) {
        var rangeStart = parseInt(range[2], 10);
        var rangeEnd = parseInt(range[3], 10);
        if (rangeEnd < rangeStart) throw new Error(AIPT_text("sequencePattern"));
        return {
            pattern: range[1] + "%0" + range[2].length + "d" + range[4] + range[5],
            start: rangeStart,
            firstPath: range[1] + range[2] + range[4] + range[5]
        };
    }
    var match = value.match(/^(.*?)(\d+)([^\d\/\\]*\.[^.\/\\]+)$/);
    if (!match) throw new Error(AIPT_text("sequencePattern"));
    var padding = match[2].length;
    var pattern = match[1] + "%0" + padding + "d" + match[3];
    return {pattern: pattern, start: parseInt(match[2], 10), firstPath: value};
}

function AIPT_findTargetLayer(comp) {
    var selected = comp.selectedLayers;
    var i;
    var fallback = null;
    var fallbackCount = 0;

    for (i = 0; i < selected.length; i++) {
        if (AIPT_isVideoLayer(selected[i])) return selected[i];
    }
    for (i = 1; i <= comp.numLayers; i++) {
        if (AIPT_isVideoLayer(comp.layer(i))) {
            fallback = comp.layer(i);
            fallbackCount++;
        }
    }
    if (fallbackCount === 1) return fallback;
    throw new Error(AIPT_text("selectOneVideo"));
}

function AIPT_getFootageContext(language) {
    AIPT_setLanguage(language);
    try {
        if (!app.project || !(app.project.activeItem instanceof CompItem)) {
            return AIPT_result(false, {error: AIPT_text("openComp")});
        }
        var comp = app.project.activeItem;
        var layer = AIPT_findTargetLayer(comp);
        var source = layer.source;
        var file = source.file;
        if (!file || !file.exists) {
            return AIPT_result(false, {error: AIPT_text("missingSource")});
        }
        if (layer.timeRemapEnabled) {
            return AIPT_result(false, {error: AIPT_text("timeRemap")});
        }
        if (layer.stretch <= 0) {
            return AIPT_result(false, {error: AIPT_text("reverseStretch")});
        }

        var sourceFPS = 1 / source.frameDuration;
        var sourceFrameCount = Math.round(source.duration * sourceFPS);
        /* startTime is where source frame zero lies on the composition timeline. */
        var trimSourceIn = Math.max(0, (layer.inPoint - layer.startTime) * layer.stretch / 100);
        var trimSourceOut = Math.min(source.duration, (layer.outPoint - layer.startTime) * layer.stretch / 100);
        if (trimSourceOut <= trimSourceIn) {
            return AIPT_result(false, {error: AIPT_text("emptyRange")});
        }
        var trimInFrame = Math.max(0, Math.ceil(trimSourceIn * sourceFPS - 0.0001));
        var trimOutFrame = Math.min(
            sourceFrameCount,
            Math.max(trimInFrame + 1, Math.ceil(trimSourceOut * sourceFPS - 0.0001))
        );
        var sourceTime = (comp.time - layer.startTime) * layer.stretch / 100;
        sourceTime = Math.max(trimSourceIn, Math.min(trimSourceOut, sourceTime));
        var currentSourceFrame = Math.max(
            trimInFrame,
            Math.min(trimOutFrame - 1, Math.floor(sourceTime * sourceFPS + 0.0001))
        );
        var extension = AIPT_extension(file.fsName);
        var isSequence = AIPT_isSequenceExtension(extension);
        var sequence = isSequence ? AIPT_sequenceDescriptor(file.fsName) : null;
        var directPreview = extension === "mp4" || extension === "m4v";
        return AIPT_result(true, {
            layerIndex: layer.index,
            layerId: (typeof layer.id === "number" ? layer.id : 0),
            layerName: layer.name,
            compName: comp.name,
            compId: (typeof comp.id === "number" ? comp.id : 0),
            compWidth: comp.width,
            compHeight: comp.height,
            compDuration: comp.duration,
            compTime: comp.time,
            sourcePath: file.fsName,
            sourceMediaPath: sequence ? sequence.firstPath : file.fsName,
            sourceInputPath: sequence ? sequence.pattern : file.fsName,
            sourceKind: isSequence ? "sequence" : "movie",
            sourceSequenceStart: sequence ? sequence.start : 0,
            sourceColorSpace: extension === "exr" ? "linear" : "srgb",
            requiresFFmpegPreview: !directPreview,
            sourceExtension: extension,
            sourceName: source.name,
            sourceWidth: source.width,
            sourceHeight: source.height,
            sourceDuration: source.duration,
            sourceFrameRate: sourceFPS,
            sourceFrameCount: sourceFrameCount,
            sourceTrimInFrame: trimInFrame,
            sourceTrimOutFrameExclusive: trimOutFrame,
            sourceTrimInTime: trimSourceIn,
            sourceTrimOutTime: trimSourceOut,
            currentSourceTime: sourceTime,
            currentSourceFrame: currentSourceFrame,
            layerStartTime: layer.startTime,
            layerInPoint: layer.inPoint,
            layerOutPoint: layer.outPoint,
            layerStretch: layer.stretch,
            threeDLayer: layer.threeDLayer,
            pixelAspect: source.pixelAspect
        });
    } catch (error) {
        return AIPT_result(false, {error: error.toString()});
    }
}

function AIPT_readText(path) {
    var file = new File(path);
    if (!file.exists) throw new Error(AIPT_text("resultFileMissing") + path);
    file.encoding = "UTF-8";
    if (!file.open("r")) throw new Error(AIPT_text("resultRead"));
    var text = file.read();
    file.close();
    return text;
}

function AIPT_clampCompTime(comp, time) {
    /* Guard against -0, negative float drift and NaN: AE rejects comp.time < 0 and comp.time === -0. */
    if (!(time > 0)) return 0;
    var duration = comp && isFinite(comp.duration) ? Number(comp.duration) : time;
    if (time > duration) return duration;
    return time;
}

/* Revalidates a saved session context without changing AE selection or composition time. */
/* Native OS file dialogs for session JSON import/export — file bytes are read/written by panel Node fs */
function AIPT_sessionSaveFileDialog(defaultName, language) {
    AIPT_setLanguage(language);
    try {
        var prompt = language === "en" ? "Save OpenTrack session JSON" : "Сохранить сессию OpenTrack в JSON";
        var target = File.saveDialog(prompt, "*.json");
        if (!target) return AIPT_result(true, {cancelled: true});
        var path = target.fsName;
        if (!/\.json$/i.test(path)) path += ".json";
        return AIPT_result(true, {path: path});
    } catch (error) {
        return AIPT_result(false, {error: error.toString()});
    }
}

function AIPT_sessionOpenFileDialog(language) {
    AIPT_setLanguage(language);
    try {
        var prompt = language === "en" ? "Open OpenTrack session JSON" : "Открыть файл сессии OpenTrack JSON";
        var target = File.openDialog(prompt, "*.json", false);
        if (!target) return AIPT_result(true, {cancelled: true});
        return AIPT_result(true, {path: target.fsName});
    } catch (error) {
        return AIPT_result(false, {error: error.toString()});
    }
}

function AIPT_revalidateSessionContext(contextText, language) {
    AIPT_setLanguage(language);
    try {
        var context = AIPT_parse(contextText);
        var comp = AIPT_resolveContextComp(context);
        if (!comp) return AIPT_result(false, {error: AIPT_text("compChanged")});
        var layer = AIPT_findLayerById(comp, context.layerId);
        if (!layer && context.layerIndex >= 1 && context.layerIndex <= comp.numLayers) {
            layer = comp.layer(context.layerIndex);
        }
        if (!AIPT_isVideoLayer(layer) || layer.source.file.fsName !== context.sourcePath) {
            return AIPT_result(false, {error: AIPT_text("layerChanged")});
        }
        if (layer.timeRemapEnabled) return AIPT_result(false, {error: AIPT_text("timeRemap")});
        if (layer.stretch <= 0) return AIPT_result(false, {error: AIPT_text("reverseStretch")});

        var source = layer.source;
        var sourceFPS = 1 / source.frameDuration;
        var sourceFrameCount = Math.round(source.duration * sourceFPS);
        var stretch = layer.stretch;
        var trimSourceIn = Math.max(0, (layer.inPoint - layer.startTime) * stretch / 100);
        var trimSourceOut = Math.min(source.duration, (layer.outPoint - layer.startTime) * stretch / 100);
        if (trimSourceOut <= trimSourceIn) return AIPT_result(false, {error: AIPT_text("emptyRange")});
        var trimInFrame = Math.max(0, Math.ceil(trimSourceIn * sourceFPS - 0.0001));
        var trimOutFrame = Math.min(
            sourceFrameCount,
            Math.max(trimInFrame + 1, Math.ceil(trimSourceOut * sourceFPS - 0.0001))
        );
        var compTimeNow = comp.time;
        var sourceTime = (compTimeNow - layer.startTime) * stretch / 100;
        sourceTime = Math.max(trimSourceIn, Math.min(trimSourceOut, sourceTime));
        var currentSourceFrame = Math.max(
            trimInFrame,
            Math.min(trimOutFrame - 1, Math.floor(sourceTime * sourceFPS + 0.0001))
        );
        var file = source.file;
        var extension = AIPT_extension(file.fsName);
        var isSequence = AIPT_isSequenceExtension(extension);
        var sequence = isSequence ? AIPT_sequenceDescriptor(file.fsName) : null;
        var directPreview = extension === "mp4" || extension === "m4v";
        return AIPT_result(true, {context: {
            ok: true,
            layerIndex: layer.index,
            layerId: (typeof layer.id === "number" ? layer.id : 0),
            layerName: layer.name,
            compName: comp.name,
            compId: (typeof comp.id === "number" ? comp.id : 0),
            compWidth: comp.width,
            compHeight: comp.height,
            compDuration: comp.duration,
            compTime: compTimeNow,
            sourcePath: file.fsName,
            sourceMediaPath: sequence ? sequence.firstPath : file.fsName,
            sourceInputPath: sequence ? sequence.pattern : file.fsName,
            sourceKind: isSequence ? "sequence" : "movie",
            sourceSequenceStart: sequence ? sequence.start : 0,
            sourceColorSpace: extension === "exr" ? "linear" : "srgb",
            requiresFFmpegPreview: context.requiresFFmpegPreview || !directPreview,
            sourceExtension: extension,
            sourceName: source.name,
            sourceWidth: source.width,
            sourceHeight: source.height,
            sourceDuration: source.duration,
            sourceFrameRate: sourceFPS,
            sourceFrameCount: sourceFrameCount,
            sourceTrimInFrame: trimInFrame,
            sourceTrimOutFrameExclusive: trimOutFrame,
            sourceTrimInTime: trimSourceIn,
            sourceTrimOutTime: trimSourceOut,
            currentSourceTime: sourceTime,
            currentSourceFrame: currentSourceFrame,
            layerStartTime: layer.startTime,
            layerInPoint: layer.inPoint,
            layerOutPoint: layer.outPoint,
            layerStretch: layer.stretch,
            threeDLayer: layer.threeDLayer,
            pixelAspect: source.pixelAspect
        }});
    } catch (error) {
        return AIPT_result(false, {error: error.toString()});
    }
}

function AIPT_sourceTimeToCompTime(comp, layer, sourceTime) {
    var stretch = layer.stretch ? Number(layer.stretch) : 100;
    return AIPT_clampCompTime(comp, layer.startTime + sourceTime * stretch / 100);
}

function AIPT_compMatchesContextLayer(comp, context) {
    if (!comp || !(comp instanceof CompItem)) return false;
    try {
        var layer = AIPT_findLayerById(comp, context.layerId);
        if (!layer && context.layerIndex >= 1 && context.layerIndex <= comp.numLayers) {
            layer = comp.layer(context.layerIndex);
        }
        if (!AIPT_isVideoLayer(layer) || !layer.source || !layer.source.file) return false;
        return layer.source.file.fsName === context.sourcePath;
    } catch (err) {
        return false;
    }
}

/* Finds the composition where tracking started even if focus moved to Project panel or another tab. */
function AIPT_resolveContextComp(context) {
    if (!app.project) return null;
    var active = app.project.activeItem;
    if (active instanceof CompItem && AIPT_compMatchesContextLayer(active, context)) {
        if (!context.compId || active.id === context.compId) return active;
    }
    var numItems = (typeof app.project.numItems === "number") ? app.project.numItems : 0;
    if (numItems > 0 && typeof app.project.item === "function") {
        var i, item;
        if (context.compId > 0) {
            for (i = 1; i <= numItems; i++) {
                item = app.project.item(i);
                if (item instanceof CompItem && item.id === context.compId && AIPT_compMatchesContextLayer(item, context)) {
                    return item;
                }
            }
        }
        if (context.compName) {
            for (i = 1; i <= numItems; i++) {
                item = app.project.item(i);
                if (item instanceof CompItem && item.name === context.compName && AIPT_compMatchesContextLayer(item, context)) {
                    return item;
                }
            }
        }
    }
    if (active instanceof CompItem && AIPT_compMatchesContextLayer(active, context)) return active;
    return null;
}

function AIPT_sourceToComp(comp, layer, x, y, time) {
    time = AIPT_clampCompTime(comp, time);
    if (typeof layer.sourcePointToComp === "function") {
        /* This AE API evaluates transforms at comp.time, not at an argument. */
        comp.time = time;
        return layer.sourcePointToComp([x, y]);
    }

    /* Fallback for older hosts: ordinary 2D layer transforms only. */
    var position = layer.property("Transform").property("Position").valueAtTime(time, false);
    var anchor = layer.property("Transform").property("Anchor Point").valueAtTime(time, false);
    var scale = layer.property("Transform").property("Scale").valueAtTime(time, false);
    var rotation = layer.property("Transform").property("Rotation").valueAtTime(time, false);
    var dx = (x - anchor[0]) * scale[0] / 100;
    var dy = (y - anchor[1]) * scale[1] / 100;
    var radians = rotation * Math.PI / 180;
    var cos = Math.cos(radians);
    var sin = Math.sin(radians);
    return [
        position[0] + dx * cos - dy * sin,
        position[1] + dx * sin + dy * cos
    ];
}

function AIPT_findLayerById(comp, id) {
    if (!id) return null;
    for (var i = 1; i <= comp.numLayers; i++) {
        if (comp.layer(i).id === id) return comp.layer(i);
    }
    return null;
}

/* Multiple objects, one Null per item. itemsText is a JSON array of {name, label, result}. */
function AIPT_setLinearKeys(property, times, values) {
    property.setValuesAtTimes(times, values);
    for (var keyIndex = 1; keyIndex <= property.numKeys; keyIndex++) {
        property.setInterpolationTypeAtKey(
            keyIndex, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR
        );
    }
}

function AIPT_applyTracksToNulls(contextText, itemsText, language) {
    AIPT_setLanguage(language);
    var undoOpen = false;
    var comp = null;
    var originalCompTime = null;
    try {
        var context = AIPT_parse(contextText);
        var items = AIPT_parse(itemsText);
        if (!items || !items.length) throw new Error(AIPT_text("noTracks"));
        comp = AIPT_resolveContextComp(context);
        if (!comp) throw new Error(AIPT_text("compChanged"));
        originalCompTime = comp.time;
        var layer = AIPT_findLayerById(comp, context.layerId);
        if (!layer) layer = comp.layer(context.layerIndex);
        if (!AIPT_isVideoLayer(layer) || layer.source.file.fsName !== context.sourcePath) {
            throw new Error(AIPT_text("layerChanged"));
        }

        var prepared = [];
        var skippedOccludedTotal = 0;
        var skippedOutsideTotal = 0;
        var itemIndex;
        for (itemIndex = 0; itemIndex < items.length; itemIndex++) {
            var item = items[itemIndex];
            var result = item.result;
            if (!result || !result.tracks || !result.tracks.length) continue;
            if (Math.abs(result.resolution[0] - context.sourceWidth) > 1 ||
                    Math.abs(result.resolution[1] - context.sourceHeight) > 1) {
                throw new Error(AIPT_text("sizeMismatch"));
            }
            var track = result.tracks[0];
            var positions = track.positions;
            var occluded = track.occluded || [];
            var itemProps = item.props || {position: true};
            var hiddenMode = itemProps.hiddenMode || "skip";
            var offX = isFinite(Number(item.offsetX)) ? Number(item.offsetX) : 0;
            var offY = isFinite(Number(item.offsetY)) ? Number(item.offsetY) : 0;
            var fps = result.fps || context.sourceFrameRate;
            var times = [];
            var values = [];
            var rotTimes = [];
            var rotValues = [];
            var scaleTimes = [];
            var scaleValues = [];
            var opTimes = [];
            var opValues = [];
            var rotArr = result.rotation || [];
            var scaleArr = result.scale || [];
            var skippedOccluded = 0;
            var skippedOutside = 0;
            var i;
            for (i = 0; i < positions.length; i++) {
                var sourceTime = (result.start_frame + i) / fps;
                var rawCompTime = layer.startTime + sourceTime * layer.stretch / 100;
                if (rawCompTime < layer.inPoint - 0.00001 || rawCompTime > layer.outPoint + 0.00001 ||
                        rawCompTime < -0.00001 || rawCompTime > comp.duration + 0.00001) {
                    skippedOutside++;
                    continue;
                }
                var compTime = AIPT_sourceTimeToCompTime(comp, layer, sourceTime);
                var isOccluded = occluded[i] === true;
                if (itemProps.opacity) {
                    opTimes.push(compTime);
                    opValues.push(isOccluded ? 0 : 100);
                }
                if (isOccluded && hiddenMode === "skip") {
                    skippedOccluded++;
                    continue;
                }
                if (!positions[i]) continue;
                var point = AIPT_sourceToComp(comp, layer, positions[i][0], positions[i][1], compTime);
                times.push(compTime);
                values.push([point[0] + offX, point[1] + offY]);
                if (i < rotArr.length && rotArr[i] !== null && rotArr[i] !== undefined) {
                    rotTimes.push(compTime);
                    rotValues.push(Number(rotArr[i]));
                }
                if (i < scaleArr.length && scaleArr[i]) {
                    scaleTimes.push(compTime);
                    scaleValues.push([Number(scaleArr[i][0]), Number(scaleArr[i][1])]);
                }
            }
            if (!times.length && !(itemProps.opacity && opTimes.length)) continue;
            skippedOccludedTotal += skippedOccluded;
            skippedOutsideTotal += skippedOutside;
            prepared.push({
                item: item, times: times, values: values,
                rotTimes: rotTimes, rotValues: rotValues, scaleTimes: scaleTimes, scaleValues: scaleValues,
                opTimes: opTimes, opValues: opValues
            });
        }
        comp.time = originalCompTime;
        if (!prepared.length) throw new Error(AIPT_text("noMultiVisible"));

        app.beginUndoGroup("OpenTrack: create tracked Nulls");
        undoOpen = true;
        var created = [];
        var totalKeyframes = 0;
        var totalOpacityKeys = 0;
        var createdNames = [];
        for (itemIndex = 0; itemIndex < prepared.length; itemIndex++) {
            var entry = prepared[itemIndex];
            var nullLayer = comp.layers.addNull();
            nullLayer.name = entry.item.name || ("AI Track — " + layer.name);
            nullLayer.label = entry.item.label || 8;
            nullLayer.comment = "OpenTrack | " + context.sourcePath;
            nullLayer.moveBefore(layer);
            var itemProps = entry.item.props || {position: true};
            if (itemProps.position !== false && entry.times.length) {
                AIPT_setLinearKeys(nullLayer.property("Transform").property("Position"), entry.times, entry.values);
            }
            if (itemProps.rotation && entry.rotTimes.length) {
                AIPT_setLinearKeys(nullLayer.property("Transform").property("Rotation"), entry.rotTimes, entry.rotValues);
            }
            if (itemProps.scale && entry.scaleTimes.length) {
                AIPT_setLinearKeys(nullLayer.property("Transform").property("Scale"), entry.scaleTimes, entry.scaleValues);
            }
            if (itemProps.opacity && entry.opTimes.length) {
                AIPT_setLinearKeys(nullLayer.property("Transform").property("Opacity"), entry.opTimes, entry.opValues);
                totalOpacityKeys += entry.opTimes.length;
            }
            created.push(nullLayer);
            createdNames.push(nullLayer.name);
            totalKeyframes += entry.times.length;
        }
        comp.time = originalCompTime;
        layer.selected = false;
        for (itemIndex = 0; itemIndex < created.length; itemIndex++) created[itemIndex].selected = true;
        app.endUndoGroup();
        undoOpen = false;

        return AIPT_result(true, {
            nullCount: created.length,
            nullNames: createdNames,
            nullName: createdNames[0],
            keyframes: totalKeyframes,
            opacityKeyframes: totalOpacityKeys,
            occludedFrames: skippedOccludedTotal,
            outsideFrames: skippedOutsideTotal
        });
    } catch (error) {
        if (comp && originalCompTime !== null) comp.time = originalCompTime;
        if (undoOpen) app.endUndoGroup();
        return AIPT_result(false, {error: error.toString()});
    }
}

/* Writes ONLY the refined manual frames onto Position of the selected target layer.
   Existing keys outside these frames and their interpolation are left untouched. */
function AIPT_applyManualKeysToSelectedLayer(contextText, payloadText, language) {
    AIPT_setLanguage(language);
    var undoOpen = false;
    var comp = null;
    var originalCompTime = null;
    try {
        var context = AIPT_parse(contextText);
        var payload = AIPT_parse(payloadText);
        var result = payload.result;
        var frames = payload.frames || [];
        if (!result || !result.tracks || !result.tracks[0] || !frames.length) {
            throw new Error(AIPT_text("noTracks"));
        }
        if (Math.abs(result.resolution[0] - context.sourceWidth) > 1 ||
                Math.abs(result.resolution[1] - context.sourceHeight) > 1) {
            throw new Error(AIPT_text("sizeMismatch"));
        }
        comp = AIPT_resolveContextComp(context);
        if (!comp) throw new Error(AIPT_text("compChanged"));
        var layer = AIPT_findLayerById(comp, context.layerId);
        if (!layer) layer = comp.layer(context.layerIndex);
        if (!AIPT_isVideoLayer(layer) || layer.source.file.fsName !== context.sourcePath) {
            throw new Error(AIPT_text("layerChanged"));
        }
        var selected = comp.selectedLayers;
        if (!selected || !selected.length) throw new Error(AIPT_text("selectTargetLayer"));
        var targetLayer = selected[0];
        if ((targetLayer.id && targetLayer.id === layer.id) || targetLayer === layer) {
            throw new Error(AIPT_text("sourceLayerSelected"));
        }
        var positionProp = targetLayer.property("Transform").property("Position");
        var transformGroup = targetLayer.property("Transform");
        var rotationProp = transformGroup ? transformGroup.property("Rotation") : null;
        var scaleProp = transformGroup ? transformGroup.property("Scale") : null;
        var canPos = (payload.channels && payload.channels.position !== undefined) ? !!payload.channels.position : true;
        var canRot = !!(payload.channels && payload.channels.rotation);
        var canScale = !!(payload.channels && payload.channels.scale);
        if (canPos && (!positionProp || typeof positionProp.setValueAtTime !== "function")) {
            throw new Error(AIPT_text("selectTargetLayer"));
        }
        var positions = result.tracks[0].positions;
        var rotArr = result.rotation || [];
        var scaleArr = result.scale || [];
        var startFrame = Number(result.start_frame) || 0;
        var fps = result.fps || context.sourceFrameRate;
        var offX = isFinite(Number(payload.offsetX)) ? Number(payload.offsetX) : 0;
        var offY = isFinite(Number(payload.offsetY)) ? Number(payload.offsetY) : 0;
        function sortedValidFrames(list, checkFn) {
            var out = [];
            var seen = {};
            for (var fi = 0; fi < (list || []).length; fi++) {
                var af = Math.round(Number(list[fi]));
                var vi = af - startFrame;
                if (vi < 0 || vi >= positions.length || seen[af]) continue;
                if (checkFn && !checkFn(vi)) continue;
                seen[af] = true;
                out.push(af);
            }
            out.sort(function (a, b) { return a - b; });
            return out;
        }
        var posFrames = canPos ? sortedValidFrames(payload.frames || [], function (vi) { return !!positions[vi]; }) : [];
        var rotFrames = canRot ? sortedValidFrames(payload.rotationFrames || [], function (vi) {
            return vi < rotArr.length && rotArr[vi] !== null && rotArr[vi] !== undefined;
        }) : [];
        var scaleFrames = canScale ? sortedValidFrames(payload.scaleFrames || [], function (vi) {
            return vi < scaleArr.length && !!scaleArr[vi];
        }) : [];
        if (!posFrames.length && !rotFrames.length && !scaleFrames.length) throw new Error(AIPT_text("noVisible"));

        originalCompTime = comp.time;
        app.beginUndoGroup("OpenTrack: apply refined keys to layer");
        undoOpen = true;
        var keysAdded = 0;
        var keysUpdated = 0;
        var skippedOutside = 0;
        var posKeysCount = 0, rotKeysCount = 0, scaleKeysCount = 0;
        var tol = 0.0001;
        var tasks = [];
        if (posFrames.length) tasks.push({prop: positionProp, kind: "pos", frames: posFrames});
        if (rotFrames.length && rotationProp && typeof rotationProp.setValueAtTime === "function") tasks.push({prop: rotationProp, kind: "rot", frames: rotFrames});
        if (scaleFrames.length && scaleProp && typeof scaleProp.setValueAtTime === "function") tasks.push({prop: scaleProp, kind: "scale", frames: scaleFrames});

        for (var tIdx = 0; tIdx < tasks.length; tIdx++) {
            var task = tasks[tIdx];
            var prop = task.prop;
            for (var k = 0; k < task.frames.length; k++) {
                var absF = task.frames[k];
                var sourceTime = absF / fps;
                var rawCompTime = layer.startTime + sourceTime * layer.stretch / 100;
                if (rawCompTime < layer.inPoint - 0.00001 || rawCompTime > layer.outPoint + 0.00001 ||
                        rawCompTime < -0.00001 || rawCompTime > comp.duration + 0.00001) {
                    skippedOutside++;
                    continue;
                }
                var compTime = AIPT_sourceTimeToCompTime(comp, layer, sourceTime);
                var valIdx = absF - startFrame;
                var value = null;
                if (task.kind === "pos") {
                    var srcPos = positions[valIdx];
                    var point = AIPT_sourceToComp(comp, layer, srcPos[0], srcPos[1], compTime);
                    value = [point[0] + offX, point[1] + offY];
                    var curPos = prop.valueAtTime(compTime, true);
                    if (curPos && curPos.length === 3) value.push(curPos[2]);
                } else if (task.kind === "rot") {
                    value = Number(rotArr[valIdx]);
                } else {
                    var srcScale = scaleArr[valIdx];
                    value = [Number(srcScale[0]), Number(srcScale[1])];
                    var curScale = prop.valueAtTime(compTime, true);
                    if (curScale && curScale.length === 3) value.push(Number(curScale[2]));
                }
                var nearest = prop.numKeys > 0 ? prop.nearestKeyIndex(compTime) : 0;
                var existed = nearest > 0 && Math.abs(prop.keyTime(nearest) - compTime) < tol;
                prop.setValueAtTime(compTime, value);
                var writtenIndex = prop.nearestKeyIndex(compTime);
                if (writtenIndex >= 1 && prop.numKeys >= 1 &&
                        Math.abs(prop.keyTime(writtenIndex) - compTime) < tol) {
                    prop.setInterpolationTypeAtKey(
                        writtenIndex, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR
                    );
                }
                if (existed) keysUpdated++;
                else keysAdded++;
                if (task.kind === "pos") posKeysCount++;
                else if (task.kind === "rot") rotKeysCount++;
                else scaleKeysCount++;
            }
        }
        comp.time = originalCompTime;
        app.endUndoGroup();
        undoOpen = false;
        return AIPT_result(true, {
            layerName: targetLayer.name,
            selectedCount: selected.length,
            keysWritten: keysAdded + keysUpdated,
            keysAdded: keysAdded,
            keysUpdated: keysUpdated,
            positionKeys: posKeysCount,
            rotationKeys: rotKeysCount,
            scaleKeys: scaleKeysCount,
            skippedOutside: skippedOutside
        });
    } catch (error) {
        if (comp && originalCompTime !== null) comp.time = originalCompTime;
        if (undoOpen) app.endUndoGroup();
        return AIPT_result(false, {error: error.toString()});
    }
}

/* Imports per-frame source-space positions from Position keys of selected comp layers.
   Each imported layer becomes a separate track result the panel can treat like a tracked group. */
function AIPT_importTracksFromSelectedLayers(contextText, language) {
    AIPT_setLanguage(language);
    var comp = null;
    var originalCompTime = null;
    try {
        var context = AIPT_parse(contextText);
        comp = AIPT_resolveContextComp(context);
        if (!comp) throw new Error(AIPT_text("compChanged"));
        originalCompTime = comp.time;
        var layer = AIPT_findLayerById(comp, context.layerId);
        if (!layer) layer = comp.layer(context.layerIndex);
        if (!AIPT_isVideoLayer(layer) || layer.source.file.fsName !== context.sourcePath) {
            throw new Error(AIPT_text("layerChanged"));
        }
        var selected = comp.selectedLayers;
        if (!selected || !selected.length) throw new Error(AIPT_text("importNoLayersSelected"));

        var fps = context.sourceFrameRate || 25;
        var stretch = layer.stretch ? Number(layer.stretch) : 100;
        var inSourceTime = Math.max(0, (layer.inPoint - layer.startTime) * 100 / stretch);
        var outSourceTime = Math.min(layer.source.duration, (layer.outPoint - layer.startTime) * 100 / stretch);
        var trimInFrame = typeof context.sourceTrimInFrame === "number" ? context.sourceTrimInFrame : 0;
        var trimOutExclusive = typeof context.sourceTrimOutFrameExclusive === "number" ?
            context.sourceTrimOutFrameExclusive : Math.round(layer.source.duration * fps);
        var minCompTime = Math.max(0, layer.inPoint);
        var maxCompTime = Math.min(comp.duration, layer.outPoint);

        var imported = [];
        var skippedCount = 0;
        var skippedSourceCount = 0;
        var i;
        for (i = 0; i < selected.length; i++) {
            var target = selected[i];
            if ((target.id && target.id === layer.id) || target === layer) {
                skippedCount++;
                skippedSourceCount++;
                continue;
            }
            var posProp = null;
            try {
                posProp = target.property("Transform").property("Position");
            } catch (propErr) { posProp = null; }
            if (!posProp || posProp.numKeys < 1) {
                skippedCount++;
                continue;
            }
            var keyFirstComp = posProp.keyTime(1);
            var keyLastComp = posProp.keyTime(posProp.numKeys);
            var firstFrame = Math.max(Math.ceil(inSourceTime * fps - 0.0001), trimInFrame,
                Math.round((keyFirstComp - layer.startTime) * 100 / stretch * fps));
            var lastFrame = Math.min(Math.ceil(outSourceTime * fps - 0.0001) - 1, trimOutExclusive - 1,
                Math.round((keyLastComp - layer.startTime) * 100 / stretch * fps));
            /* Tighten to comp duration bounds */
            if (firstFrame > lastFrame) {
                skippedCount++;
                continue;
            }
            if (lastFrame - firstFrame > 9999) lastFrame = firstFrame + 9999;

            var positions = [];
            var occluded = [];
            var compTime, posVal, srcPt, validFlag;
            for (var f = firstFrame; f <= lastFrame; f++) {
                var sourceTime = f / fps;
                var rawComp = layer.startTime + sourceTime * stretch / 100;
                validFlag = rawComp >= minCompTime - 0.00001 && rawComp <= maxCompTime + 0.00001;
                if (!validFlag) {
                    positions.push(null);
                    occluded.push(true);
                    continue;
                }
                compTime = AIPT_sourceTimeToCompTime(comp, layer, sourceTime);
                comp.time = compTime;
                posVal = posProp.valueAtTime(compTime, false);
                if (typeof layer.compPointToSource === "function") {
                    srcPt = layer.compPointToSource([Number(posVal[0]), Number(posVal[1])]);
                } else {
                    var tf = layer.property("Transform");
                    var lp = tf.property("Position").valueAtTime(compTime, false);
                    var la = tf.property("Anchor Point").valueAtTime(compTime, false);
                    var ls = tf.property("Scale").valueAtTime(compTime, false);
                    var lr = tf.property("Rotation").valueAtTime(compTime, false) * Math.PI / 180;
                    var ldx = Number(posVal[0]) - lp[0], ldy = Number(posVal[1]) - lp[1];
                    srcPt = [
                        (ldx * Math.cos(lr) + ldy * Math.sin(lr)) * 100 / ls[0] + la[0],
                        (-ldx * Math.sin(lr) + ldy * Math.cos(lr)) * 100 / ls[1] + la[1]
                    ];
                }
                positions.push([Math.round(Number(srcPt[0]) * 10) / 10, Math.round(Number(srcPt[1]) * 10) / 10]);
                occluded.push(false);
            }
            /* Trim leading/trailing invalid frames so result.start_frame aligns with positions[0] */
            var firstValid = 0;
            while (firstValid < positions.length && !positions[firstValid]) firstValid++;
            var lastValid = positions.length - 1;
            while (lastValid >= firstValid && !positions[lastValid]) lastValid--;
            if (lastValid < firstValid) {
                skippedCount++;
                continue;
            }
            var cleanPositions = positions.slice(firstValid, lastValid + 1);
            var cleanOccluded = occluded.slice(firstValid, lastValid + 1);
            imported.push({
                name: target.name || ("Imported " + (imported.length + 1)),
                label: target.label || 0,
                layerId: target.id || 0,
                start_frame: firstFrame + firstValid,
                fps: fps,
                resolution: [context.sourceWidth, context.sourceHeight],
                positions: cleanPositions,
                occluded: cleanOccluded,
                firstCompTime: keyFirstComp,
                lastCompTime: keyLastComp
            });
        }
        comp.time = originalCompTime;
        if (!imported.length) {
            if (skippedSourceCount === selected.length) throw new Error(AIPT_text("importSourceOnly"));
            throw new Error(AIPT_text("importNoPositionKeys"));
        }
        return AIPT_result(true, {
            layers: imported,
            skippedCount: skippedCount,
            importedCount: imported.length
        });
    } catch (error) {
        if (comp && originalCompTime !== null) comp.time = originalCompTime;
        return AIPT_result(false, {error: error.toString()});
    }
}

function AIPT_applyTrackToNull(contextText, resultPath, language) {
    AIPT_setLanguage(language);
    var undoOpen = false;
    var comp = null;
    var originalCompTime = null;
    try {
        var context = AIPT_parse(contextText);
        var result = AIPT_parse(AIPT_readText(resultPath));
        comp = AIPT_resolveContextComp(context);
        if (!comp) throw new Error(AIPT_text("compChanged"));
        originalCompTime = comp.time;
        var layer = AIPT_findLayerById(comp, context.layerId);
        if (!layer) layer = comp.layer(context.layerIndex);
        if (!AIPT_isVideoLayer(layer) || layer.source.file.fsName !== context.sourcePath) {
            throw new Error(AIPT_text("layerChanged"));
        }
        if (!result.tracks || !result.tracks.length) {
            throw new Error(AIPT_text("noTracks"));
        }
        if (Math.abs(result.resolution[0] - context.sourceWidth) > 1 ||
                Math.abs(result.resolution[1] - context.sourceHeight) > 1) {
            throw new Error(AIPT_text("sizeMismatch"));
        }

        var track = result.tracks[0];
        var positions = track.positions;
        var occluded = track.occluded || [];
        var fps = result.fps || context.sourceFrameRate;
        var nullLayer;
        var positionProperty;
        var times = [];
        var values = [];
        var skippedOccluded = 0;
        var skippedOutside = 0;
        var i;
        var sourceTime;
        var compTime;
        var point;

        app.beginUndoGroup("OpenTrack: create tracked Null");
        undoOpen = true;
        nullLayer = comp.layers.addNull();
        nullLayer.name = "AI Track — " + layer.name;
        nullLayer.label = 8;
        nullLayer.comment = "OpenTrack | " + context.sourcePath;
        nullLayer.moveBefore(layer);
        positionProperty = nullLayer.property("Transform").property("Position");

        for (i = 0; i < positions.length; i++) {
            if (occluded[i] === true) {
                skippedOccluded++;
                continue;
            }
            sourceTime = (result.start_frame + i) / fps;
            var rawCompTime = layer.startTime + sourceTime * layer.stretch / 100;
            if (rawCompTime < layer.inPoint - 0.00001 || rawCompTime > layer.outPoint + 0.00001 ||
                    rawCompTime < -0.00001 || rawCompTime > comp.duration + 0.00001) {
                skippedOutside++;
                continue;
            }
            compTime = AIPT_sourceTimeToCompTime(comp, layer, sourceTime);
            point = AIPT_sourceToComp(comp, layer, positions[i][0], positions[i][1], compTime);
            times.push(compTime);
            values.push([point[0], point[1]]);
        }

        comp.time = originalCompTime;

        if (!times.length) {
            throw new Error(AIPT_text("noVisible"));
        }
        positionProperty.setValuesAtTimes(times, values);
        for (i = 1; i <= positionProperty.numKeys; i++) {
            positionProperty.setInterpolationTypeAtKey(
                i,
                KeyframeInterpolationType.LINEAR,
                KeyframeInterpolationType.LINEAR
            );
        }
        layer.selected = false;
        nullLayer.selected = true;
        app.endUndoGroup();
        undoOpen = false;

        return AIPT_result(true, {
            nullName: nullLayer.name,
            keyframes: times.length,
            occludedFrames: skippedOccluded,
            outsideFrames: skippedOutside
        });
    } catch (error) {
        if (comp && originalCompTime !== null) comp.time = originalCompTime;
        if (undoOpen) app.endUndoGroup();
        return AIPT_result(false, {error: error.toString()});
    }
}

function AIPT_frameNumberAtEnd(filePath) {
    var name = String(filePath).replace(/^.*[\/\\]/, "").replace(/\.[^.]+$/, "");
    var digits = "";
    for (var i = name.length - 1; i >= 0; i--) {
        var ch = name.charAt(i);
        if (ch >= "0" && ch <= "9") digits = ch + digits;
        else if (digits.length) break;
    }
    return digits.length ? parseInt(digits, 10) : 0;
}

/* OutputModule Format/Channels/Depth are read-only in After Effects scripting (measured on 26.3):
   templates are the only way to pick PNG, and stock template names are localized. So try candidate
   templates from om.templates and verify the actual Format via getSettings after applying. */
function AIPT_outputModuleFormat(om) {
    try {
        var gsEnum = (typeof GetSettingsFormat !== "undefined" && GetSettingsFormat.STRING) ? GetSettingsFormat.STRING : "STRING";
        var settings = om.getSettings(gsEnum);
        if (!settings) return "";
        var fmt = "";
        if (settings.Format !== undefined && settings.Format !== null) fmt = String(settings.Format);
        if (fmt && /png/i.test(fmt)) return fmt;
        try {
            var info = settings["Output File Info"];
            var tpl = info && info["File Template"] ? String(info["File Template"]) : "";
            if (/\.png$/i.test(tpl)) return fmt || "PNG";
        } catch (ignoreTpl) {}
        return fmt;
    } catch (ignoreGet) {
        return "";
    }
}

function AIPT_applyPngTemplateToModule(om, preferredName) {
    var candidates = [];
    function pushCandidate(name) {
        if (!name) return;
        name = String(name);
        for (var c = 0; c < candidates.length; c++) if (candidates[c] === name) return;
        candidates.push(name);
    }
    pushCandidate(preferredName);
    pushCandidate("PNG Sequence");
    var names = [];
    try { names = om.templates || []; } catch (ignoreNames) { names = []; }
    var i;
    for (i = 0; i < names.length; i++) {
        if (String(names[i]).toLowerCase() === "png sequence") pushCandidate(names[i]);
    }
    for (i = 0; i < names.length; i++) {
        if (/png/i.test(String(names[i]))) pushCandidate(names[i]);
    }
    /* AE's built-in hidden PNG templates are named "_HIDDEN X-Factor 16" / "... Premul" (X-Factor = PNG exporter).
       Custom template packs often hide stock names but keep these; names alone are never trusted anyway. */
    for (i = 0; i < names.length; i++) {
        if (/x-factor/i.test(String(names[i]))) pushCandidate(names[i]);
    }
    /* Last resort: probe every remaining template on our temporary output module and verify actual Format. */
    for (i = 0; i < names.length; i++) pushCandidate(names[i]);
    for (i = 0; i < candidates.length; i++) {
        try { om.applyTemplate(candidates[i]); } catch (applyErr) { continue; }
        if (/png/i.test(AIPT_outputModuleFormat(om))) return candidates[i];
    }
    return "";
}

function AIPT_listOutputTemplateNames(om, maxCount) {
    var names = [];
    try { names = om.templates || []; } catch (ignoreList) { names = []; }
    var out = [];
    for (var i = 0; i < names.length && out.length < maxCount; i++) out.push(String(names[i]));
    return out.join(", ");
}

/* Renders only the selected layer's source frames (trim range) through AE Render Queue into a PNG
   sequence so any codec supported by AE and project OCIO/ACES color are applied. Cleans up temp items. */
function AIPT_renderLayerFramesToPng(contextText, optionsText, language) {
    AIPT_setLanguage(language);
    var tempComp = null;
    var rqItem = null;
    var touchedItems = [];
    var renderCalled = false;
    var compTimeOriginal = null;
    try {
        var context = AIPT_parse(contextText);
        var options = AIPT_parse(optionsText || "{}");
        if (app.project.renderQueue && app.project.renderQueue.rendering) {
            throw new Error(AIPT_text("aeRenderBusy"));
        }
        var comp = AIPT_resolveContextComp(context);
        if (!comp) throw new Error(AIPT_text("compChanged"));
        compTimeOriginal = comp.time;
        var layer = AIPT_findLayerById(comp, context.layerId);
        if (!layer) layer = comp.layer(context.layerIndex);
        if (!AIPT_isVideoLayer(layer) || layer.source.file.fsName !== context.sourcePath) {
            throw new Error(AIPT_text("layerChanged"));
        }

        var fps = Number(context.sourceFrameRate) || (1 / layer.source.frameDuration);
        var firstFrame = Number(context.sourceTrimInFrame);
        var lastFrameExclusive = Number(context.sourceTrimOutFrameExclusive);
        if (!isFinite(firstFrame) || !isFinite(lastFrameExclusive) || lastFrameExclusive <= firstFrame) {
            firstFrame = 0;
            lastFrameExclusive = Math.round(layer.source.duration * fps);
        }
        var count = Math.max(1, Math.round(lastFrameExclusive - firstFrame));
        var width = Math.round(Number(context.sourceWidth) || layer.source.width);
        var height = Math.round(Number(context.sourceHeight) || layer.source.height);

        var outDirPath = String(options.outDir || "");
        if (!outDirPath) throw new Error(AIPT_text("resultFileMissing") + "outDir");
        var folder = new Folder(outDirPath);
        if (!folder.exists && !folder.create()) throw new Error("Cannot create folder: " + outDirPath);

        /* Remove stale PNGs from an earlier render in the same folder to keep ordering exact. */
        var existingPngs = folder.getFiles("*.png");
        for (var ep = 0; ep < existingPngs.length; ep++) {
            try { existingPngs[ep].remove(); } catch (ignoreRemove) {}
        }

        var compDuration = Math.max(Number(context.sourceDuration) || 0, (lastFrameExclusive / fps) + 1);
        tempComp = app.project.items.addComp("OpenTrack Temp Frames", width, height, 1, compDuration, fps);
        var footageLayer = tempComp.layers.add(layer.source);
        footageLayer.stretch = 100;
        footageLayer.startTime = 0;
        tempComp.workAreaStart = firstFrame / fps;
        tempComp.workAreaDuration = count / fps;

        rqItem = app.project.renderQueue.items.add(tempComp);
        var ourRqIndex = app.project.renderQueue.numItems;
        rqItem.render = true;
        rqItem.timeSpanStart = firstFrame / fps;
        rqItem.timeSpanDuration = count / fps;

        var om = rqItem.outputModule(1);
        var chosenTemplate = AIPT_applyPngTemplateToModule(om, options.outputTemplate);
        if (!chosenTemplate) {
            throw new Error(AIPT_text("aeNoPngTemplate") + AIPT_listOutputTemplateNames(om, 15));
        }
        var baseName = String(options.fileBase || "opentrack_frame");
        var usedMethod = "renderQueue";
        om.file = new File(folder.fsName + "/" + baseName + "_[####].png");
        try { if (typeof PostRenderAction !== "undefined") om.postRenderAction = PostRenderAction.NONE; } catch (ignorePra) {}
        try { rqItem.skipFrames = 0; } catch (ignoreSkip) {}

        /* Mute any other queued items so we never render the user's unrelated render queue jobs. */
        for (var qi = 1; qi <= app.project.renderQueue.numItems; qi++) {
            if (qi === ourRqIndex) continue;
            var qItem = app.project.renderQueue.item(qi);
            touchedItems.push({item: qItem, wasRender: qItem.render});
            qItem.render = false;
        }

        renderCalled = true;
        app.project.renderQueue.render();
        var rqStatus = "";
        try { rqStatus = String(rqItem.status); } catch (ignoreStatus) {}
        var omFormatNow = AIPT_outputModuleFormat(om);

        /* Restore flags before touching/removing our queue item. */
        for (var ri = 0; ri < touchedItems.length; ri++) {
            touchedItems[ri].item.render = touchedItems[ri].wasRender;
        }
        touchedItems = [];
        try { if (rqItem) rqItem.remove(); } catch (ignoreRq) {}
        rqItem = null;
        try { if (tempComp) tempComp.remove(); } catch (ignoreComp) {}
        tempComp = null;

        var files = folder.getFiles("*.png");
        var entries = [];
        for (var fi = 0; fi < files.length; fi++) {
            var fObj = files[fi];
            if (!fObj || !fObj.fsName) continue;
            var fname = String(fObj.name || fObj.fsName).toLowerCase();
            if (fname.slice(-4) !== ".png") continue;
            entries.push({path: fObj.fsName, num: AIPT_frameNumberAtEnd(fObj.fsName)});
        }
        entries.sort(function (a, b) {
            if (a.num !== b.num) return a.num - b.num;
            return a.path < b.path ? -1 : (a.path > b.path ? 1 : 0);
        });
        if (!entries.length) {
            throw new Error(AIPT_text("aeRenderEmpty") + " (" + chosenTemplate + " / " + (omFormatNow || "?") + ", status: " + (rqStatus || "?") + ")");
        }
        if (entries.length !== count) {
            throw new Error(AIPT_text("aeFrameMismatch") + entries.length + " / " + count + " (status: " + (rqStatus || "?") + ")");
        }

        var paths = [];
        for (var pi = 0; pi < entries.length; pi++) paths.push(entries[pi].path);
        var manifest = {
            files: paths,
            start_frame: firstFrame,
            count: paths.length,
            width: width,
            height: height,
            fps: fps,
            frame_source_method: usedMethod,
            sourceFrameCount: Number(context.sourceFrameCount) || Math.round(Number(context.sourceDuration || 0) * fps)
        };
        var manifestFile = new File(folder.fsName + "/manifest.json");
        manifestFile.encoding = "UTF-8";
        if (!manifestFile.open("w")) throw new Error("Cannot write manifest: " + manifestFile.fsName);
        manifestFile.write(AIPT_stringify(manifest));
        manifestFile.close();
        if (comp && compTimeOriginal !== null) comp.time = compTimeOriginal;

        return AIPT_result(true, {
            manifestPath: manifestFile.fsName,
            dir: folder.fsName,
            frameCount: paths.length,
            startFrame: firstFrame,
            method: usedMethod
        });
    } catch (error) {
        if (renderCalled) {
            for (var rj = 0; rj < touchedItems.length; rj++) {
                try { touchedItems[rj].item.render = touchedItems[rj].wasRender; } catch (ignoreRestore) {}
            }
        }
        touchedItems = [];
        try { if (rqItem) rqItem.remove(); } catch (ignoreRq2) {}
        try { if (tempComp) tempComp.remove(); } catch (ignoreComp2) {}
        try { if (app.project.activeItem instanceof CompItem && compTimeOriginal !== null) app.project.activeItem.time = compTimeOriginal; } catch (ignoreTime) {}
        return AIPT_result(false, {error: error.toString()});
    }
}

/* Schedules reopening in the host app so the panel can close itself right after this call returns. */
function AIPT_schedulePanelReopen(delayMs) {
    try {
        var delay = parseInt(delayMs, 10);
        if (!(delay > 0)) delay = 1800;
        var menuId = app.findMenuCommandId("OpenTrack");
        if (!menuId) return AIPT_result(false, {error: "Menu command 'OpenTrack' not found"});
        var reopenCode = 'var m=app.findMenuCommandId("OpenTrack");if(m>0){app.executeCommand(m);}';
        var taskId = app.scheduleTask(reopenCode, delay, false);
        return AIPT_result(true, {taskId: taskId, delay: delay});
    } catch (error) {
        return AIPT_result(false, {error: error.toString()});
    }
}
