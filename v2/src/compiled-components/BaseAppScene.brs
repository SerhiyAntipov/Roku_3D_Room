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
