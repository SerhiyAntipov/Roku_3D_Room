' Константи проєкту v1 (BrightScript + roScreen).
' Структура береться із doc/constants.brs: одна функція, що повертає асоціативний масив.
' Секрети (токени, ідентифікатори каналів) сюди не переносимо.

function constants() as object
    appBuild = "0.1.0"

    ' --- Середовища: залишити розкоментованим один artsBaseUrl ---
    ' LOCAL (XAMPP)
    ' artsBaseUrl = "http://192.168.0.100/cdn/v_1_0_1_3D_Room/"
    ' CDN
    artsBaseUrl = "https://cdn.slotstv.xyz/games/slots1/v_1_0_1_3D_Room/"

    ' Внутрішня роздільність рендера (для тестів: 1280x720 або 1024x576).
    screenW = 1280
    screenH = 720

    return {
        appBuild: appBuild
        artsBaseUrl: artsBaseUrl
        retryFileDownloadNum: 3

        ' --- Екран ---
        screenWidth: screenW
        screenHeight: screenH

        ' --- Камера ---
        fov: 700.0 * screenW / 1280.0 ' фокусна відстань у пікселях, масштабується з шириною (кут огляду сталий)
        nearPlane: 0.1
        turnSpeedDeg: 60.0 ' швидкість ручного повороту, град/с

        ' --- Тестовий сценарій (див. doc/test-scenario.md) ---
        autoRotateDegPerSec: 30.0
        benchSeconds: 10
        roomHalfX: 5.0
        roomHalfY: 1.5
        roomHalfZ: 10.0
        gridStep: 1.0
        wallStep: 2.0
    }
end function
