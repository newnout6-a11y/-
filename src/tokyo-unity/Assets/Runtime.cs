using UnityEngine;

namespace Touge
{
    public sealed partial class Runtime : MonoBehaviour
    {
        static void ConfigurePlayer(Camera camera)
        {
            Application.runInBackground = true;
            Application.targetFrameRate = -1;
            QualitySettings.vSyncCount = 0;
            QualitySettings.antiAliasing = 0;
#if UNITY_WEBGL && !UNITY_EDITOR
            WebGLInput.captureAllKeyboardInput = false;
#endif
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(.12f,.12f,.11f,1);
            camera.allowHDR = false;
            camera.allowMSAA = false;
            camera.cullingMask = 0;
        }
    }
}
