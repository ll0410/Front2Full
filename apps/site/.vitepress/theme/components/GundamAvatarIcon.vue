<script setup lang="ts">
/**
 * 启动界面使用的高达头像（矢量版，按 sprite 1:1 还原，只保留头部）：
 * 从 GUNDAMS[0] 头部裁剪（21×18）的像素数据中剔除左右下角的肩甲/胸甲像素，
 * 只对头部像素提取颜色区域轮廓，再用 Douglas-Peucker 折线简化把像素阶梯还原成斜边与直角。
 * viewBox 仍为 21×18（底部留空），眼睛中心仍是 (7.5, 8.5) / (13.5, 8.5)，光束可直接对准。
 * 左右耳朵的路径分别包在 .ear--left / .ear--right 里，供启动界面的耳朵展开动画使用。
 */
</script>

<template>
  <svg class="gundam-avatar" viewBox="0 0 21 18" aria-hidden="true">
    <path d="M5.00 4.00L1.00 1.00 1.00 0.00 3.00 0.00 3.00 1.00 4.00 1.00 4.00 2.00 5.00 2.00 5.00 3.00 9.00 6.00 9.00 8.00 10.00 8.00 10.00 9.00 9.00 9.00 9.00 8.00 8.00 8.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 7.00L13.00 8.00 12.00 8.00 12.00 6.00 13.00 6.00 13.00 5.00 14.00 5.00 14.00 4.00 15.00 4.00 18.00 0.00 20.00 0.00 20.00 1.00 19.00 1.00 19.00 2.00 18.00 2.00 18.00 3.00 17.00 3.00 17.00 4.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M12.00 10.00L13.00 10.00 13.00 11.00 12.00 11.00 12.00 13.00 11.00 13.00 11.00 12.00 9.00 13.00 9.00 11.00 8.00 11.00 8.00 10.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M6.00 10.00L6.00 13.00 5.00 13.00 5.00 8.00 6.00 8.00 6.00 7.00 5.00 7.00 5.00 5.00 8.00 7.00 8.00 8.00 6.00 8.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <g class="ear ear--left">
      <path d="M0.00 5.00L1.00 5.00 1.00 7.00 2.00 7.00 3.00 11.00 1.00 10.00Z" fill="#81848c" stroke="#81848c" stroke-width="0.3" stroke-linejoin="round" />
    </g>
    <g class="ear ear--right">
      <path d="M20.00 5.00L21.00 5.00 21.00 8.00 20.00 8.00 20.00 10.00 18.00 11.00 18.00 9.00 19.00 9.00Z" fill="#81848c" stroke="#81848c" stroke-width="0.3" stroke-linejoin="round" />
    </g>
    <path d="M5.00 9.00L5.00 12.00 4.00 12.00 4.00 7.00 6.00 7.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M16.00 7.00L17.00 7.00 17.00 12.00 16.00 12.00 16.00 8.00 15.00 8.00 15.00 7.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M15.00 7.00L15.00 8.00 13.00 8.00 15.00 5.00 16.00 5.00 16.00 7.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M15.00 8.00L16.00 8.00 16.00 13.00 15.00 13.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M15.00 10.00L15.00 13.00 14.00 13.00 14.00 11.00 13.00 11.00 13.00 10.00 14.00 10.00 14.00 9.00 15.00 9.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M12.00 7.00L11.00 9.00 9.00 8.00 9.00 6.00 12.00 6.00Z" fill="#e91b24" stroke="#e91b24" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M10.00 3.00L9.00 3.00 9.00 1.00 12.00 1.00 12.00 3.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M7.00 12.00L7.00 13.00 6.00 13.00 6.00 9.00 8.00 10.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M12.00 4.00L9.00 4.00 9.00 6.00 8.00 6.00 8.00 4.00 9.00 4.00 9.00 3.00 12.00 3.00Z" fill="#9da0aa" stroke="#9da0aa" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M8.00 14.00L13.00 14.00 13.00 15.00 8.00 15.00Z" fill="#9da0aa" stroke="#9da0aa" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 14.00L15.00 14.00 15.00 16.00 13.00 16.00Z" fill="#1d1d1d" stroke="#1d1d1d" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M7.00 16.00L6.00 16.00 6.00 14.00 8.00 14.00 8.00 16.00Z" fill="#1d1d1d" stroke="#1d1d1d" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M9.00 3.00L9.00 4.00 7.00 5.00 7.00 3.00 8.00 3.00 8.00 2.00 9.00 2.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 4.00L12.00 4.00 12.00 2.00 14.00 3.00 14.00 5.00 13.00 5.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M7.00 13.00L8.00 13.00 8.00 11.00 9.00 11.00 9.00 13.00 8.00 13.00 8.00 14.00 7.00 14.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M10.00 15.00L12.00 15.00 12.00 16.00 9.00 16.00 9.00 15.00Z" fill="#81848c" stroke="#81848c" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M9.00 0.00L12.00 0.00 12.00 1.00 9.00 1.00Z" fill="#9da0aa" stroke="#9da0aa" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M9.00 9.00L12.00 9.00 12.00 10.00 9.00 10.00Z" fill="#9da0aa" stroke="#9da0aa" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M10.00 4.00L11.00 4.00 11.00 5.00 9.00 6.00 9.00 4.00Z" fill="#4def41" stroke="#4def41" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 12.00L13.00 13.00 12.00 13.00 12.00 11.00 13.00 11.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M14.00 13.00L13.00 13.00 13.00 11.00 14.00 11.00Z" fill="#656565" stroke="#656565" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M7.00 13.00L7.00 11.00 8.00 11.00 8.00 13.00Z" fill="#656565" stroke="#656565" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M12.00 13.00L13.00 13.00 13.00 14.00 11.00 14.00 11.00 13.00Z" fill="#81848c" stroke="#81848c" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M9.00 13.00L10.00 13.00 10.00 14.00 8.00 14.00 8.00 13.00Z" fill="#81848c" stroke="#81848c" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M12.00 4.00L13.00 4.00 13.00 6.00 12.00 6.00Z" fill="#9da0aa" stroke="#9da0aa" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M14.00 8.00L15.00 8.00 15.00 9.00 14.00 9.00Z" fill="#1d1d1d" stroke="#1d1d1d" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M14.00 9.00L14.00 10.00 13.00 10.00 13.00 9.00Z" fill="#1d1d1d" stroke="#1d1d1d" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M6.00 8.00L7.00 8.00 7.00 9.00 6.00 9.00Z" fill="#1d1d1d" stroke="#1d1d1d" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M7.00 9.00L8.00 9.00 8.00 10.00 7.00 10.00Z" fill="#1d1d1d" stroke="#1d1d1d" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M17.00 12.00L18.00 12.00 18.00 13.00 17.00 13.00Z" fill="#1d1d1d" stroke="#1d1d1d" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M8.00 8.00L9.00 8.00 9.00 9.00 8.00 9.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 8.00L13.00 9.00 12.00 9.00 12.00 8.00Z" fill="#cdd1de" stroke="#cdd1de" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M8.00 15.00L9.00 15.00 9.00 16.00 8.00 16.00Z" fill="#101010" stroke="#101010" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M12.00 15.00L13.00 15.00 13.00 16.00 12.00 16.00Z" fill="#101010" stroke="#101010" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M12.00 8.00L12.00 9.00 11.00 9.00 11.00 8.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 13.00L14.00 13.00 14.00 14.00 13.00 14.00Z" fill="#b7bac6" stroke="#b7bac6" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M14.00 13.00L15.00 13.00 15.00 14.00 14.00 14.00Z" fill="#656565" stroke="#656565" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M6.00 13.00L7.00 13.00 7.00 14.00 6.00 14.00Z" fill="#656565" stroke="#656565" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M10.00 12.00L11.00 12.00 11.00 13.00 10.00 13.00Z" fill="#e91b24" stroke="#e91b24" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 8.00L14.00 8.00 14.00 9.00 13.00 9.00Z" class="eye-block eye-block--a" fill="#fefc2a" stroke="#fefc2a" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M13.00 9.00L13.00 10.00 12.00 10.00 12.00 9.00Z" class="eye-block eye-block--b" fill="#fefc2a" stroke="#fefc2a" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M8.00 9.00L9.00 9.00 9.00 10.00 8.00 10.00Z" class="eye-block eye-block--b" fill="#fefc2a" stroke="#fefc2a" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M8.00 9.00L7.00 9.00 7.00 8.00 8.00 8.00Z" class="eye-block eye-block--a" fill="#fefc2a" stroke="#fefc2a" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M11.00 5.00L12.00 5.00 12.00 6.00 11.00 6.00Z" fill="#4def41" stroke="#4def41" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M10.00 5.00L11.00 5.00 11.00 6.00 10.00 6.00Z" fill="#41c937" stroke="#41c937" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M11.00 5.00L11.00 4.00 12.00 4.00 12.00 5.00Z" fill="#41c937" stroke="#41c937" stroke-width="0.3" stroke-linejoin="round" />
    <path d="M10.00 13.00L11.00 13.00 11.00 14.00 10.00 14.00Z" fill="#ca171f" stroke="#ca171f" stroke-width="0.3" stroke-linejoin="round" />
  </svg>
</template>
