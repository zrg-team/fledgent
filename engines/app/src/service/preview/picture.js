const img = document.querySelector('img')
img.onclick = () => document.body.classList.toggle('real')
const fit = () => {
  const most = Math.floor(Math.min(innerWidth / img.naturalWidth, innerHeight / img.naturalHeight) * 0.8)
  if (Math.max(img.naturalWidth, img.naturalHeight) > 200 || most < 2) return
  img.className = 'small'
  img.width = img.naturalWidth * Math.min(most, 12)
}
img.complete && img.naturalWidth ? fit() : (img.onload = fit)
