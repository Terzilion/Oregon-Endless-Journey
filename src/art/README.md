# Графические материалы

Встроенный imagegen использован для двух изображений. Они упакованы в WebP. Дополнительные ресурсы перечислены ниже. Фотография служит фоном меню и не показывает игровой рендер.

## road.webp

Use case: photorealistic-natural. Create a premium atmospheric fullscreen BACKGROUND photograph, wide 16:9 horizontal 2048x1152 key art for a Pacific Northwest road trip simulator. Completely textless, no interface. A stunning cinematic still taken outside at eye level behind an older, slightly boxy deep bronze forest-green 1980s American station wagon with a slim roof luggage rack, driving away on an empty rain soaked two lane highway that snakes into the mist of Oregon. Its two glowing RED tail lights make long vivid streaked reflections on wet black asphalt with double amber yellow centerlines and white edge line. Position wagon centered at 68 percent width, 66 percent height, rear three quarter view, medium size subject occupying 18 percent of image width. On the FAR RIGHT shoulder at mid distance a single small cozy rustic cedar roadside cafe with warm golden lit glass windows, porch lamp, thin wooden power poles with sagging wires. Background of enormous dark green Douglas fir pines, layered sweeping forested Cascade ridges with white wispy rolling low mist between them, silver soft cloudy sky at blue hour before sunset. The entire LEFT third is shadowy dense tall fir forest going out of frame at top, especially dark and low contrast to allow overlay text later. Gorgeous analog film photography, atmospheric depth, tranquil moody subtle petrol blue grey colour grade, natural detail, deep blacks, copper highlights, crisp wet texture. Grounded and realistic. No people, no other vehicles, no text, no graphic design, no lettering or logos anywhere, no borders, no lens flare.

## fir.webp

Use case: photorealistic-natural. Game asset foliage atlas, landscape canvas. Exactly FOUR distinct individually isolated entire tall old Pacific Northwest Douglas fir and western hemlock trees from base of trunk to very tip standing upright next to each other in ONE horizontal ROW of four equally spaced trees. Each tree is photorealistic, tall and narrow, detailed feathery foliage, irregular branches, small gaps in the crowns, different naturalistic silhouettes, deep rich muted evergreen green needles, thin brown textured trunks with exposed lower portion, overcast soft ambient lighting. Full height of all four trees should fill the image vertically. Front orthographic elevation telephoto view. One tree centered in each equal quarter of the canvas (12.5%, 37.5%, 62.5%, 87.5% x), each tree inside its own column with narrow transparent margin, no overlap, no cropping. True transparent background including gaps between branches, no ground, no shadows, no grass, no labels, no border. This is a cutout sheet of real photographic trees for realistic architectural visualization.

## Шрифты

Manrope Medium и Cormorant Garamond Medium взяты из пакетов Fontsource. Применяется SIL Open Font License 1.1. Тексты лицензий расположены рядом с файлами шрифтов.

## Материалы, модели и освещение

[Poly Haven, CC0 1.0](https://polyhaven.com/license). Карты WebP без суффикса содержат альбедо, -n — нормали OpenGL, -p — AO, шероховатость и высоту. Для металлической поверхности zinc третий канал хранит металличность. В talus.bin упакованы три упрощённые сетки из glTF. Панорамы HDR используются для окружения и облаков.

- asphalt — [asphalt_02](https://polyhaven.com/a/asphalt_02)
- bark — [pine_bark](https://polyhaven.com/a/pine_bark)
- floor — [forest_ground_04](https://polyhaven.com/a/forest_ground_04)
- duff — [forest_leaves_02](https://polyhaven.com/a/forest_leaves_02)
- meadow — [aerial_grass_rock](https://polyhaven.com/a/aerial_grass_rock)
- moss — [mossy_rock](https://polyhaven.com/a/mossy_rock)
- gravel — [gravel_ground_01](https://polyhaven.com/a/gravel_ground_01)
- zinc — [metal_plate](https://polyhaven.com/a/metal_plate)
- leather — [brown_leather](https://polyhaven.com/a/brown_leather), обивка салона. Суффикс -r обозначает шероховатость
- walnut — [american_walnut_veneer](https://polyhaven.com/a/american_walnut_veneer), деревянные вставки в дверях и на панели
- talus.bin — [rock_moss_set_01](https://polyhaven.com/a/rock_moss_set_01)
- misty_pines.hdr — [misty_pines](https://polyhaven.com/a/misty_pines)
- clouds.hdr — [kloofendal_overcast_puresky](https://polyhaven.com/a/kloofendal_overcast_puresky)

См. также [растительность](forest.md) и [постройки](stop-credits.md).

## Референсы салона и дороги

При моделировании изучены фотографии [панели универсала Volvo 240 1993 года, Mr.choppers](https://commons.wikimedia.org/wiki/File:1993_Volvo_240_Classic_dashboard_%28US%29.jpg) и [Forest Road 5500, Gary Halvorson, Oregon State Archives](https://commons.wikimedia.org/wiki/File:Forest_Road_5500,_Coast_Range_-_DPLA_-_8f659b299d014281ad2b566805d6e5ed.jpg). Сами фотографии в игру не включены. Геометрия салона создаётся в interior.ts.

## Музыка

timberline.mp3 и low-tide.mp3 — два фрагмента оригинальной инструментальной записи, сгенерированной для игры с помощью Sound. Встроенный проигрыватель работает без подключения к сети.
