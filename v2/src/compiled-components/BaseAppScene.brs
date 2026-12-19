' Copyright (c) 2026 Roku, Inc.
' SPDX-License-Identifier: MIT

sub init()
    print "BaseAppScene init"

    di = CreateObject("roDeviceInfo")
    uiResolution = di.GetUIResolution()

    print "uiResolution: "; uiResolution.name

    ' Set a simple background color for the scene
    m.top.backgroundColor = "0x000000FF"

    appRoot = m.top.findNode("appRoot")
    if appRoot <> invalid
        print "AppRoot found and initialized"
        appRoot.setFocus(true) ' Set initial focus to the root (key shim)
    else
        print "ERROR: AppRoot (id appRoot) not found; initial focus not set"
    end if
end sub
