' v1: BrightScript + roScreen. Статична каркасна 3D-кімната з обертанням (yaw/pitch) і замірами FPS.
' Керування: Left/Right = yaw, Up/Down = pitch, OK = увімк/вимк авто-обертання, Back = вихід.

sub Main()
    cfg = constants()

    screen = CreateObject("roScreen", true, cfg.screenWidth, cfg.screenHeight)
    port = CreateObject("roMessagePort")
    screen.SetMessagePort(port)
    screen.SetAlphaEnable(true)

    font = CreateObject("roFontRegistry").GetDefaultFont()

    verts = BuildRoom(cfg) ' плоский масив: пари вершин, кожна лінія = дві вершини
    lineCount = verts.Count() \ 2
    print "[v1] build=" + cfg.appBuild + " res=" + cfg.screenWidth.ToStr() + "x" + cfg.screenHeight.ToStr() + " lines=" + lineCount.ToStr()

    ' Стан камери
    yaw = 0.0
    pitch = 0.0
    autoRotate = true
    keyLeft = false
    keyRight = false
    keyUp = false
    keyDown = false

    ' Лічильники FPS / заміру
    frameTimer = CreateObject("roTimespan")
    benchTimer = CreateObject("roTimespan")
    secTimer = CreateObject("roTimespan")
    frameTimer.Mark()
    benchTimer.Mark()
    secTimer.Mark()
    framesThisSec = 0
    fps = 0
    benchFrames = 0
    maxFrameMs = 0
    benchDone = false

    deg2rad = 0.01745329
    white = &hFFFFFFFF
    gray = &h808080FF
    black = &h000000FF

    running = true
    while running
        ' --- Ввід ---
        msg = port.GetMessage()
        while msg <> invalid
            if type(msg) = "roUniversalControlEvent"
                id = msg.GetInt()
                if id = 0 then running = false
                if id = 4 then keyLeft = true
                if id = 104 then keyLeft = false
                if id = 5 then keyRight = true
                if id = 105 then keyRight = false
                if id = 2 then keyUp = true
                if id = 102 then keyUp = false
                if id = 3 then keyDown = true
                if id = 103 then keyDown = false
                if id = 6 then autoRotate = not autoRotate
            end if
            msg = port.GetMessage()
        end while

        ' --- Час кадру ---
        frameMs = frameTimer.TotalMilliseconds()
        frameTimer.Mark()
        dt = frameMs / 1000.0
        if frameMs > maxFrameMs then maxFrameMs = frameMs

        ' --- Оновлення камери ---
        if autoRotate then yaw = yaw + cfg.autoRotateDegPerSec * deg2rad * dt
        if keyLeft then yaw = yaw - cfg.turnSpeedDeg * deg2rad * dt
        if keyRight then yaw = yaw + cfg.turnSpeedDeg * deg2rad * dt
        if keyUp then pitch = pitch + cfg.turnSpeedDeg * deg2rad * dt
        if keyDown then pitch = pitch - cfg.turnSpeedDeg * deg2rad * dt
        if pitch > 1.2 then pitch = 1.2
        if pitch < -1.2 then pitch = -1.2

        ' --- Малювання ---
        screen.Clear(black)
        DrawWire(screen, verts, yaw, pitch, cfg, gray)
        screen.DrawText("FPS " + fps.ToStr() + "  lines " + lineCount.ToStr(), 40, 30, white, font)
        screen.SwapBuffers()

        ' --- Статистика ---
        framesThisSec = framesThisSec + 1
        benchFrames = benchFrames + 1
        if secTimer.TotalMilliseconds() >= 1000
            fps = framesThisSec
            framesThisSec = 0
            secTimer.Mark()
            print "[v1] fps=" + fps.ToStr()
        end if
        if not benchDone and benchTimer.TotalMilliseconds() >= cfg.benchSeconds * 1000
            avg = benchFrames / (benchTimer.TotalMilliseconds() / 1000.0)
            print "[v1] BENCH lines=" + lineCount.ToStr() + " avgFps=" + Str(avg) + " maxFrameMs=" + maxFrameMs.ToStr()
            benchDone = true
        end if
    end while
end sub

' Перетворює вершини світу у простір камери (yaw, потім pitch), відсікає за near plane,
' проєктує в екран і малює лінії.
sub DrawWire(screen as object, verts as object, yaw as float, pitch as float, cfg as object, color as integer)
    cy = Cos(yaw)
    sy = Sin(yaw)
    cp = Cos(pitch)
    sp = Sin(pitch)
    near = cfg.nearPlane
    fov = cfg.fov
    cx = cfg.screenWidth / 2
    cyScreen = cfg.screenHeight / 2

    n = verts.Count()
    i = 0
    while i < n
        a = verts[i]
        b = verts[i + 1]
        i = i + 2

        ' Камера в (0,0,0), дивиться вздовж +Z. Світ обертається на -yaw та -pitch.
        ax = a[0] * cy - a[2] * sy
        az1 = a[0] * sy + a[2] * cy
        ay = a[1] * cp - az1 * sp
        az = a[1] * sp + az1 * cp

        bx = b[0] * cy - b[2] * sy
        bz1 = b[0] * sy + b[2] * cy
        by = b[1] * cp - bz1 * sp
        bz = b[1] * sp + bz1 * cp

        ' Near-plane clipping
        if az < near and bz < near
            ' повністю за спиною
        else
            if az < near
                t = (near - az) / (bz - az)
                ax = ax + (bx - ax) * t
                ay = ay + (by - ay) * t
                az = near
            else if bz < near
                t = (near - bz) / (az - bz)
                bx = bx + (ax - bx) * t
                by = by + (ay - by) * t
                bz = near
            end if
            x1 = cx + ax / az * fov
            y1 = cyScreen - ay / az * fov
            x2 = cx + bx / bz * fov
            y2 = cyScreen - by / bz * fov
            ' Відсікання: лінії повністю поза екраном пропускаємо (як у v2)
            sw = cfg.screenWidth
            sh = cfg.screenHeight
            if not ((x1 < 0 and x2 < 0) or (x1 > sw and x2 > sw) or (y1 < 0 and y2 < 0) or (y1 > sh and y2 > sh))
                screen.DrawLine(x1, y1, x2, y2, color)
            end if
        end if
    end while
end sub

' Будує каркас: підлога та стеля (сітка), вертикалі на стінах, три колони.
' Повертає плоский масив точок [x,y,z]; кожні дві сусідні точки утворюють лінію.
function BuildRoom(cfg as object) as object
    v = []
    hx = cfg.roomHalfX
    hy = cfg.roomHalfY
    hz = cfg.roomHalfZ
    g = cfg.gridStep
    w = cfg.wallStep

    ' Підлога і стеля: поперечні лінії (const z) та поздовжні (const x)
    for each yy in [-hy, hy]
        z = -hz
        while z <= hz + 0.001
            AddLine(v, -hx, yy, z, hx, yy, z)
            z = z + g
        end while
        x = -hx
        while x <= hx + 0.001
            AddLine(v, x, yy, -hz, x, yy, hz)
            x = x + g
        end while
    end for

    ' Вертикалі на бокових стінах (x = ±hx) та торцевих (z = ±hz)
    z = -hz
    while z <= hz + 0.001
        AddLine(v, -hx, -hy, z, -hx, hy, z)
        AddLine(v, hx, -hy, z, hx, hy, z)
        z = z + w
    end while
    x = -hx
    while x <= hx + 0.001
        AddLine(v, x, -hy, -hz, x, hy, -hz)
        AddLine(v, x, -hy, hz, x, hy, hz)
        x = x + w
    end while

    ' Три колони (каркасні паралелепіпеди) на різній глибині та різних боках
    AddColumn(v, -2.5, 6.0, 0.4, hy)
    AddColumn(v, 2.0, -4.0, 0.4, hy)
    AddColumn(v, 0.0, 1.0, 0.4, hy)

    return v
end function

sub AddLine(v as object, x1 as float, y1 as float, z1 as float, x2 as float, y2 as float, z2 as float)
    v.Push([x1, y1, z1])
    v.Push([x2, y2, z2])
end sub

' Колона з центром (cx, cz), напіврозміром r, від підлоги до стелі.
sub AddColumn(v as object, cx as float, cz as float, r as float, hy as float)
    x0 = cx - r : x1 = cx + r
    z0 = cz - r : z1 = cz + r
    y0 = -hy : y1 = hy
    ' вертикальні ребра
    AddLine(v, x0, y0, z0, x0, y1, z0)
    AddLine(v, x1, y0, z0, x1, y1, z0)
    AddLine(v, x1, y0, z1, x1, y1, z1)
    AddLine(v, x0, y0, z1, x0, y1, z1)
    ' нижнє та верхнє кільця
    for each yy in [y0, y1]
        AddLine(v, x0, yy, z0, x1, yy, z0)
        AddLine(v, x1, yy, z0, x1, yy, z1)
        AddLine(v, x1, yy, z1, x0, yy, z1)
        AddLine(v, x0, yy, z1, x0, yy, z0)
    end for
end sub
