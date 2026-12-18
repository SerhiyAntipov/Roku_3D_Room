' Copyright (c) 2026 Roku, Inc.
' SPDX-License-Identifier: MIT

sub init()
    print "BaseAppScene init"

    di = CreateObject("roDeviceInfo")
    uiResolution = di.GetUIResolution()

    print "uiResolution: "; uiResolution.name

    ' Set a simple background color for the scene
    m.top.backgroundColor = "0x000000FF"

    v2 = m.top.findNode("v2")
    m.v2 = v2
    m.keySeq = 0
    if v2 <> invalid
        print "V2 component found and initialized"
        v2.setFocus(true) ' Set initial focus to the V2 component
    else
        print "ERROR: V2 component (id v2) not found; initial focus not set"
    end if
end sub

' Пульт: кожне натискання/відпускання передається в TS-вузол полем key = "<клавіша>:<1|0>:<лічильник>"
function onKeyEvent(key as String, press as Boolean) as Boolean
    if m.v2 = invalid then return false
    if key = "back"
        ' Back виходить із застосунку (віддаємо системі), але коли відкрите меню налаштувань (вузол settings-menu у сцені), він іде в TS і закриває меню
        if m.top.findNode("settings-menu") = invalid then return false
    end if
    m.keySeq = m.keySeq + 1
    p = "0"
    if press then p = "1"
    m.v2.key = key + ":" + p + ":" + m.keySeq.ToStr()
    return true
end function
