' Copyright (c) 2026 Roku, Inc.
' SPDX-License-Identifier: MIT

' FocusBoundaryBaseShim BrightScript implementation.
'
' This component is the ONLY BrightScript code needed for the single-root key receiver
' pattern. It makes the anchor node focusable and routes every key event to TypeScript
' via the `keyEvent` assocarray field.
'
' Design:
'   - The anchor node extends "FocusBoundaryBaseShim" and declares `keyEvent: FieldType.Object()`
'     as an input field. On each key press or release, BrightScript writes the event to
'     that field and TypeScript observes it reactively.
'   - TypeScript writes a `handledKeys` assocarray field declaring which keys the
'     virtual focus tree currently handles. BrightScript reads this synchronously in
'     onKeyEvent — no round-trips.
'   - When `handledKeys` is empty or unset (backward compat), every key is claimed
'     unconditionally. When non-empty, only listed keys are claimed and unlisted keys
'     return false so SceneGraph can bubble them to parent nodes.
'   - All focus routing, navigation, and key dispatch happen in TypeScript (FocusBoundary
'     + nested FocusBoundary). BrightScript has no involvement beyond this one handler.

sub init()
    if m.top.subtype() = "FocusBoundaryBaseShim" then return

    m.top.focusable = true
    m.clearFocusActiveTimer = createObject("roSGNode", "Timer")
    m.clearFocusActiveTimer.duration = 0
    m.clearFocusActiveTimer.repeat = false
    m.clearFocusActiveTimer.observeField("fire", "onClearFocusActiveTimerFired")
    m.pendingFocusActiveClear = false
    m.top.observeField("focusedChild", "onFocusedChildChanged")

    ' Watch the scene's dialog field. A modal shown via scene.dialog overlays focus
    ' WITHOUT removing this anchor node from its focus chain (the node keeps
    ' hasFocus()/isInFocusChain() = true), so focusedChild alone cannot detect it.
    ' Observing scene.dialog lets us drive focusActive to false while a dialog is up.
    ' NOTE: Only covers dialogs assigned to scene.dialog. Dialogs shown via
    ' appendChild or setFocus() on a sibling node are NOT detected here.
    m.scene = m.top.getScene()
    if m.scene <> invalid
        m.scene.observeField("dialog", "onSceneDialogChanged")
    end if

    print "FocusBoundaryBaseShim initialized, subtype="; m.top.subtype(); " id="; m.top.id; " focusable set to true"
end sub

' True while a modal dialog is shown on the scene (which steals key focus from
' this subtree even though the anchor node stays in the focus chain).
function isDialogShown() as Boolean
    return m.scene <> invalid and m.scene.dialog <> invalid
end function

' Effective focus-active state: this subtree is active only when it is in the SG
' focus chain AND no modal dialog is currently shown on the scene.
function computeFocusActive() as Boolean
    return (m.top.hasFocus() or m.top.isInFocusChain()) and not isDialogShown()
end function

sub onFocusedChildChanged()
    updateFocusActive()
end sub

sub onSceneDialogChanged()
    updateFocusActive()
end sub

sub updateFocusActive()
    active = computeFocusActive()

    ' SceneGraph can transiently clear focusedChild during an in-subtree handoff
    ' (for example, SG Button 0 -> SG Button 1). Delay the false edge one tick and cancel
    ' it if focus is restored before the timer fires.
    if active then
        cancelPendingFocusActiveClear()
        setFocusActive(true)
    else if m.top.focusActive then
        scheduleFocusActiveClear()
    end if
end sub

sub onClearFocusActiveTimerFired()
    if m.pendingFocusActiveClear <> true then return

    m.pendingFocusActiveClear = false
    setFocusActive(computeFocusActive())
end sub

sub scheduleFocusActiveClear()
    m.pendingFocusActiveClear = true
    m.clearFocusActiveTimer.control = "stop"
    m.clearFocusActiveTimer.control = "start"
end sub

sub cancelPendingFocusActiveClear()
    m.pendingFocusActiveClear = false
    m.clearFocusActiveTimer.control = "stop"
end sub

sub setFocusActive(active as Boolean)
    if m.top.focusActive = active then return

    m.top.focusActive = active
    print "FocusBoundaryBaseShim focus changed, focusActive:", m.top.focusActive
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if m.top.handleAllKeys = true then
        m.top.keyEvent = { key: key, press: press }
        return true
    end if

    handledKeys = m.top.handledKeys

    ' When non-empty, only claim keys that TypeScript has declared it handles.
    if handledKeys <> invalid and handledKeys.count() > 0 then
        if handledKeys[key] <> true then
            return false
        end if
    end if

    m.top.keyEvent = { key: key, press: press }
    return true
end function
