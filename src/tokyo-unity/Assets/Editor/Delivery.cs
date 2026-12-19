using System;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

namespace Touge
{
    public static class Delivery
    {
        public static void Check()
        {
            int errors=0;
            for(int k=0;k<12;k++)
            {
                var shader=Resources.Load<Shader>("Pass"+k);
                if(!shader) throw new BuildFailedException("Run node tools/tokyo/shaders.mjs before importing the player");
                foreach(var message in ShaderUtil.GetShaderMessages(shader))
                {
                    if(message.severity.ToString()!="Error")continue;
                    Debug.LogError($"Shader {k}, {message.file} {message.line} {message.message}");
                    errors++;
                }
            }
            if(errors>0)throw new BuildFailedException($"Shader errors: {errors}");
            Debug.Log("TOUGE_SHADERS_OK");
        }

        public static void Build()
        {
            Check();
            const string sceneName = "Assets/Pass.unity";
            var scene = File.Exists(sceneName) ? EditorSceneManager.OpenScene(sceneName, OpenSceneMode.Single)
                : EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            // A serialized root also keeps MonoScript in stripped Web players.
            // Adding everything at runtime leaves the scene dependency-free.
            if (UnityEngine.Object.FindFirstObjectByType<Runtime>() == null) {
                var rig = new GameObject("Hakone");
                rig.AddComponent<Camera>();
                rig.AddComponent<Runtime>();
                if(!EditorSceneManager.SaveScene(scene, sceneName))
                    throw new BuildFailedException("Could not save the TOUGE camera rig");
            }
            EditorBuildSettings.scenes = new [] {new EditorBuildSettingsScene(sceneName, true)};
            PlayerSettings.companyName = "Touge";
            PlayerSettings.productName = "TOUGE";
            PlayerSettings.runInBackground = true;
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.WebGL, ManagedStrippingLevel.High);
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            PlayerSettings.WebGL.dataCaching = false;
            PlayerSettings.WebGL.initialMemorySize = 128;
            PlayerSettings.WebGL.maximumMemorySize = 1024;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;
            PlayerSettings.allowUnsafeCode = true;
            var build = Path.GetFullPath(Path.Combine(Application.dataPath,"../../../output/reboot/Player"));
            var options = new BuildPlayerOptions {
                scenes = new[]{ sceneName },
                locationPathName = build,
                target = BuildTarget.WebGL,
                options = BuildOptions.None
            };
            if (Environment.GetEnvironmentVariable("TOUGE_PREVIEW")=="1")
                options.options |= BuildOptions.Development;
            var report = BuildPipeline.BuildPlayer(options);
            if (report.summary.result!=BuildResult.Succeeded)
                throw new BuildFailedException($"Web player build failed. Errors {report.summary.totalErrors}");
            Debug.Log($"TOUGE_PLAYER_OK size={report.summary.totalSize}, time={report.summary.totalTime}");
        }
    }
}
