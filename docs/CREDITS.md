# Авторы и материалы

Купе «Волна», контур трассы и окружение северного порта построены непосредственно в коде этой игры. В том же проекте созданы леттеринг «ЛИВЕНЬ», пиктограммы, дорожные щиты, номерные знаки, процедурные текстуры, шейдеры и звуки Web Audio. В игре нет скачанных моделей автомобилей, фотографий, музыкальных записей или видеоподложек.

## Встроенные материалы

| Компонент | Автор и проект | Лицензия |
| --- | --- | --- |
| Three.js 0.187.0 | [three.js authors, 2010–2026](https://github.com/mrdoob/three.js) | [MIT](../licenses/third-party-three.txt) |
| Rapier 2D Compat 0.21.0 | [Dimforge EURL, Sébastien Crozet и участники проекта](https://github.com/dimforge/rapier) | [Apache 2.0](../licenses/rapier.txt) |
| Golos Text Variable 5.3.1 | [The Golos Text Project Authors](https://github.com/googlefonts/golos-text), поставка Fontsource | [SIL OFL 1.1](../licenses/golos-text.txt) |
| Roboto Condensed Variable 5.3.1 | [Google Inc.](https://github.com/googlefonts/roboto), поставка Fontsource | [SIL OFL 1.1](../licenses/roboto-condensed.txt) |

Полные тексты лицензий вложены и в автономный HTML, в блок `licenses`. Для надписей в процедурных текстурах используется доступный в системе Arial либо системный шрифт без засечек. Файлы системных шрифтов не распространяются.

Для разработки применены TypeScript, Vite, vite-plugin-singlefile, tsx и Playwright. Версии пакетов фиксирует `package-lock.json`.

## Визуальные ориентиры

- [Awwwards WebGL](https://www.awwwards.com/websites/webgl/) помог выбрать цельную композицию первого экрана с переходом в тот же игровой мир.
- В [Liquid Glass](https://liquidglass.onemorethink.dev/) изучено движение ползунка. В «Ливне» рукоятка сжимает изображение, стирает воду и управляет оборотами двигателя.
- В [видеопревью Project Endurance](https://webgpu.com/showcase/project-endurance-webgpu-racing/) изучались масштаб машины относительно дороги, свет на мокром покрытии и периферийное расположение приборов.
- [Статья Lucas Bebber на Codrops](https://tympanus.net/codrops/2015/11/04/rain-water-effect-experiments/) и [RainEffect](https://github.com/codrops/RainEffect) послужили техническим ориентиром для сливающихся капель и следов. Здесь высоты капель суммируются в одноканальной текстуре. Нормали смещают выборку из текущего кадра WebGL.
- [Страница Awards Racing](https://www.cssdesignawards.com/sites/awards-racing/50130/) не ответила в отведённое браузером время. Композиция с низким ракурсом и крупным кириллическим заголовком разработана по описанию.

Графика, видео и код этих визуальных примеров в сборку не включались.
