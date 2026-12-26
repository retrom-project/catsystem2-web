// SPDX-License-Identifier: MPL-2.0
// Frozen original DLL identities. Version is export ordinal3's result, distinct
// from a JS definition's implemented host API. Each identity is checked directly
// against the raw image and existing NativePluginModule getter by the tests.
export const VERIFIED_PPI_VERSIONS = Object.freeze([
  {
    name: 'windball',
    version: 0x20002,
    sha256: '1551ff4d125a1d204a3e1a02eeefb6a950a8e42f99b5356dc4e6bdfdc868c225',
  },
  {
    name: 'vortex',
    version: 0x20002,
    sha256: '518c4dfc3eb9d0b672b1eaa8957691f52973e87b937cbe61c4f2034932929a41',
  },
  {
    name: 'darkund',
    version: 0x20001,
    sha256: '75b5eba8dfb90f4fb92f103776577de2a782d37c53a70a0196935ff93ecce851',
  },
  {
    name: 'ground',
    version: 0x20002,
    sha256: '25be67c1b0639fa3f0c8ece326fc9abc6f070b4e8fa34d0f92c284c64b7702b1',
  },
  {
    name: 'seed',
    version: 0x20002,
    sha256: 'bae261fba6166363aff578c76a2b8350423991d81535043711796bd8aed2a049',
  },
  {
    name: 'seedrot',
    version: 0x20002,
    sha256: 'daacc29cb39f7c4844dad30362544dd952f595b19a57395cd696ef1bf163cc75',
  },
  {
    name: 'protect2',
    version: 0x20001,
    sha256: 'de7f4171590d5171d2f24407bfa26c814a82af4e25eed4e88b638ba6dfc588d2',
  },
  {
    name: 'damage',
    version: 0x20002,
    sha256: 'f9e3cab30f82306ba2ddc71c246fa8c49544e41cce5191cd5929e045f0d4361d',
  },
  {
    name: 'light',
    version: 0x20002,
    sha256: 'f3ca38b7872106b135df16b9178b1663979eb68e6fb96a9d2d9ce75a37ca9470',
  },
  {
    name: 'pond',
    version: 0x20001,
    sha256: '2b9334726ef25abb1a02533551546717e73f64af9d70bf55615b935ba7068b6b',
  },
  {
    name: 'volt',
    version: 0x20002,
    sha256: '1b3185f2ef94e37ce071712db1309ed943759e834b56931b1dde65886a80e5bf',
  },
  {
    name: 'volt2',
    version: 0x20002,
    sha256: '1f9538bebe4ca154a6da1f56402147cf3ea3163d8b27f9be1c0ef3bdf95ce60f',
  },
  {
    name: 'volt3',
    version: 0x20002,
    sha256: '56ed7435d6191d979a0b388117fdb3bf8b9822b990b7ba5ab71e893f8e1ab4ec',
  },
  {
    name: 'volt4',
    version: 0x20002,
    sha256: '14b14f685d9af57656d7de71c6b70603eead9ad87186dd7bbc8fb63e0449a644',
  },
  {
    name: 'fireball',
    version: 0x20002,
    sha256: 'bec4de69845f47e471adf3e7dbc9aca983cd52db72e83271a9404c22dded7a66',
  },
  {
    name: 'fireball',
    version: 0x20001,
    sha256: '2c8cf37be30d28021a747b2a8159ce3d4d1143940802bbf2fc9992ca04b33493',
    variant: 'fireball-2.1',
  },
  {
    name: 'fireball2',
    version: 0x20002,
    sha256: '7c382a711c5ca5066a42a9f654afdbe186a584f53ca0f169c3e69cf981b4fbd3',
  },
  {
    name: 'fireball2',
    version: 0x20001,
    sha256: '98fb8dfb2fd4b5fb802f8f9c19159f5e9111d8048624895504f8ed7ff6890ec1',
    variant: 'fireball2-2.1',
  },
  {
    name: 'firebase',
    version: 0x20002,
    sha256: 'c7ba77f27d1539e20325808949f61a27e26110bb20b7a80aab6a319b13909a36',
  },
  {
    name: 'firebase2',
    version: 0x20001,
    sha256: '5b59b5aeb0b27dabaead59ff7230b931d75f252e9ed298e18d82f996290ddc52',
  },
  {
    name: 'fireptn',
    version: 0x20001,
    sha256: 'f783b6b4e276c8cb149270316e87ca6b08c80150cd8b5045b77f789fbb189770',
  },
  {
    name: 'donyori',
    version: 0x20001,
    sha256: '5f0777bdc2bd78d64779d7360937aba088359f4ceb3e4b05cb2372b63a635258',
  },
  {
    name: 'lightball',
    version: 0x20001,
    sha256: 'dc26dbd6a6e5c4b9db9ae132c81319095da86f91ba903768fff0b43dc9324f56',
  },
  {
    name: 'twinkle',
    version: 0x20001,
    sha256: '1a472d45d4b79bdc253202af8b7037e2ea8bbc75bc888ee134537cc0756fd3c3',
  },
  {
    name: 'torch',
    version: 0x20001,
    sha256: 'd1ec0bbd80346fe945b181ef8275812f44b17af1c38f212c13f6ea6a1297fbed',
  },
  {
    name: 'tsubasa',
    version: 0x20001,
    sha256: 'bc26c7eae9cc982a2eede91583346bee6fcf798d6c6971e57aa4027261b337e0',
  },
  {
    name: 'square',
    version: 0x20001,
    sha256: '4e1fa451e5eb7b8cd96900e6ebc18f470bea08fcb3721d07e121c68f71143372',
  },
  {
    name: 'spark2',
    version: 0x20001,
    sha256: '76f5294c4ad8e3c35c4954496cd9a695216381f341edefa20977fda5c4129120',
  },
  {
    name: 'a_spark',
    version: 0x20001,
    sha256: '583e8604a5f271ffde32d68e871f2e667ef9a638e28c0bea2772ea528672a747',
  },
  {
    name: 'createsquare',
    version: 0x20001,
    sha256: '1e0d8267b8a7714bffd8b5f3242013d9e4530bd4d3d26de3b8fa4dbc632c7186',
  },
  {
    name: 'concent',
    version: 0x20001,
    sha256: '069aa47909418337c6457923a55fcf7d54e1bb8914c8a045cf1136bc97a58e74',
    variant: 'captured-settings',
  },
  {
    name: 'concent_o',
    version: 0x20001,
    sha256: '621941872d7aeb0575a7415af69cba43163f39148858a7c68ee1cf8b34e0837e',
  },
  {
    name: 'concent',
    version: 0x20001,
    sha256: '621941872d7aeb0575a7415af69cba43163f39148858a7c68ee1cf8b34e0837e',
  },
  {
    name: 'hadou',
    version: 0x20001,
    sha256: '18a9829b45f3ab4fd3cf0196878fe89fde9bec282a2b7d7335d5e38267301f9a',
  },
  {
    name: 'a_wind',
    version: 0x20001,
    sha256: '2f1dd4383294b71ee4305e62da34717408564a0ffafb2072731b85dba7cc37ad',
  },
  {
    name: 'rising4',
    version: 0x20001,
    sha256: 'c87ddc357d116570a6167e720c9b093713382db677aebc52820ef04e576bfc42',
  },
  {
    name: 'rolling',
    version: 0x20001,
    sha256: 'da3dc13eb05b4e7360549535663d474a54e759164819b58f5613fd3763d9048b',
  },
  {
    name: 'swordspark',
    version: 0x20001,
    sha256: '13f33daed17e24e42438e195b06282e492643511fce9eb433e3e61902713346b',
  },
  {
    name: 's_arrow',
    version: 0x20001,
    sha256: 'dc936c427712811478627ce24ca121faed48a5bd9259bd66a549f374f9f8b66f',
  },
  {
    name: 'a_light',
    version: 0x20001,
    sha256: 'aec7008652dc87f3e7d7c90bf4a40fbba8fd7e53d356a462de53a7ca57ed3654',
  },
  {
    name: 'rain',
    version: 0x20001,
    sha256: '350e23b794da6953f5ee47a4780331871321bd130302176c10c65e2db61d9eb7',
    variant: 'rain-origin-scale',
  },
  {
    name: 'rubble',
    version: 0x20001,
    sha256: 'e79cf1aae2c1f0e63f267201a352fe09bb7b4ceb7bd25eadbc3d96a9a3a3460d',
  },
  {
    name: 'ice',
    version: 0x20001,
    sha256: '3af77041d4c053d13c3b28cf342972ff06c187de721bfb13ec00c188cb532acf',
  },
  {
    name: 'ice2',
    version: 0x20001,
    sha256: '8abc13c57199383dcb95b8eb7599c2d0b722881eceb9577ab4b4507cdd9024e8',
  },
  {
    name: 'bang2',
    version: 0x20001,
    sha256: '9bbce135f74477cc287127ad41031922be36c64dae7622941e0d47e76a4731b8',
  },
  {
    name: 'photon',
    version: 0x20001,
    sha256: '0c5f361cff47927384a8d1c8eb8f322dd60510963d9962e06afb74b1bdb38e14',
  },
  {
    name: 'a_photon',
    version: 0x20001,
    sha256: '0c5f361cff47927384a8d1c8eb8f322dd60510963d9962e06afb74b1bdb38e14',
  },
  {
    name: 'exprode',
    version: 0x20001,
    sha256: 'b91ed75154730c2807b8d8d42ec37f9a5674d7e34bbc0e7bd9fd83c756b3fb4b',
  },
  {
    name: 'prism',
    version: 0x20001,
    sha256: 'a52b9e01131618b990865f9b9ef9ca20b871435bfbe4b7aed774c4385748cf95',
  },
  {
    name: 'prism',
    version: 131074,
    sha256: '8b8bbe1635eb4993cbe24c280586a187fd50946b5a3c5be8e7d4abd9482ef1a4',
    variant: 'wc-prism',
  },

  {
    name: 'star',
    version: 0x20001,
    sha256: 'd05283f4aaa1966976f787f87289613787463d959f1dcefb7655a5cf44144561',
  },
  {
    name: 'matrix_rain',
    version: 131074,
    sha256: '095b70ad5875f48643e40cf718d8f829efc32aae7756d82541c6baa2a615e2d7',
  },
  {
    name: 'matrix_snow',
    version: 131074,
    sha256: '4b5308a407ab2db7a318226c7e796138bd45993efc66698bf22132fd95492c68',
  },
  {
    name: 'spark',
    version: 131073,
    sha256: '4b7bd73d6135eb161f858e9c7e8261c64542aaab8321ba013bd0355ba8706c5a',
  },
  {
    name: 'spark',
    version: 0x20001,
    sha256: '76f5294c4ad8e3c35c4954496cd9a695216381f341edefa20977fda5c4129120',
    variant: 'spark2',
  },
  {
    name: 'spark_ex',
    version: 131073,
    sha256: 'bfe589c4957394b262cf5f5fc0a7a6f371848817e61a2158a602cb2db520d1a7',
  },
  {
    name: 'dust',
    version: 131073,
    sha256: '8e0528946bc29332879a636eb169b07370e08e1739ba1f60bb6a3543e0e6bec9',
  },
  {
    name: 'dust',
    version: 131073,
    sha256: '431411cb40d0c49f61b900de7f9005be9e625b03b4afa22313d28f1db512bc28',
    variant: 'dust-wander',
  },
  {
    name: 'fall_spark',
    version: 131073,
    sha256: '287be05745459d69f5d93b41f1767cf4bca538a8d1025cb050c3d24aa33ac9ad',
  },
  {
    name: 'sakura',
    version: 131073,
    sha256: '154233ec97c89dcf98b8054fc60e5ddceb58f814dd3a2ce50ce9fe994698d892',
  },
  {
    name: 'paper',
    version: 131073,
    sha256: 'eb024cd6f8a5775ee30f974912d374a9755a04c03ba91fcfebedf07ffa49bcd8',
  },
  {
    name: 'em_double',
    version: 131073,
    sha256: '2739555cad427fdba36f27fb22487b0fce145e9a83029a7a145fbe2bedbbce0f',
    variant: 'em-double-2.1',
  },
  {
    name: 'modify',
    version: 131073,
    sha256: '46d6b6689e38e3ca42b45b20e5847d9911bde3fce6092bd3d4004a537fc992b2',
  },
  {
    name: 'hanabi',
    version: 131073,
    sha256: 'ee60a041ca02bb6ef506305bf28f858a366e2a1acd5e3f80b72264869d962332',
  },
  {
    name: 'rising3',
    version: 131072,
    sha256: '5e0196bf42bd0837bf76ce04e64e77e32c218e335497fc7a96404ec5fff5361e',
  },
  {
    name: 'spiral',
    version: 131072,
    sha256: '23b12feb8a1ac96e7ea8dce95de6675d5aa96e191f38d3a0575251f456e0b5f9',
  },
  {
    name: 'happy',
    version: 131073,
    sha256: '5d8481e8a9f58d631ac630f502f50a927e2e53e48e6bd8e342b88c811504543b',
  },
  {
    name: 'asease',
    version: 131073,
    sha256: '1f6dd7f3e84b831fb0b947ab5ef2d6eeb57ba8118fff5ab9df87469699c92a3a',
  },
  {
    name: 'blur',
    version: 131074,
    sha256: 'ee4c3f91688794c30dae4947fa5b1fc7a5c0a240e5640bc6d595fc738595bd91',
  },
  {
    name: 'cmnptcl',
    version: 131074,
    sha256: 'afe0138dfde4b7c558b87e00e2518c34e55cb0866cb27ef0ba9623bdd73d1c05',
  },
  {
    name: 'cmnptcl',
    version: 131074,
    sha256: '137c565ce19826c1d34b3d4e8e04f80fe17a89747b840e083a7c66fe852b5fbc',
  },
  {
    name: 'dash',
    version: 131073,
    sha256: '2c680ed461b97d615d162588a221a812734414b68c2773e597affef9d1b049ca',
  },
  {
    name: 'em_angry',
    version: 131074,
    sha256: '384f720f7f2a061a5080c1d98d5015edc3f24bcc046d7272d1d29a1133446ae7',
  },
  {
    name: 'em_angry',
    version: 131073,
    sha256: '5c0c3c13f28a46828d493be147e99597f1b74a078538d91930d70b44c3013c96',
  },
  {
    name: 'em_common',
    version: 131073,
    sha256: '0a2e3b242202e591593b8ab371ed8956bdc3fbdcb42a4c12f73af6d9ae8f98d2',
  },
  {
    name: 'em_dis',
    version: 131073,
    sha256: '9b1e199e26217702659acc11e5ed16b594172f39a289d41e237a21867e258426',
  },
  {
    name: 'em_down',
    version: 131074,
    sha256: '447d653b6db379a9f560a3a359fb483807b5852badb9ae0507ba4ecff8a5277c',
  },
  {
    name: 'em_double',
    version: 131074,
    sha256: '5d207cb0eeb89891369c0f72aab080cf808ef2b71127aba360b693baaa059e22',
  },
  {
    name: 'em_exclamation',
    version: 131073,
    sha256: 'de23455414987fa6ba5978aa6b0882bb57a2aa0c3017d7f59fa0f670f9846b88',
  },
  {
    name: 'em_kyupin',
    version: 131074,
    sha256: 'd23634d199719cad9a1e7d49981becb878a9d7251941d0a09c74572855f66ee9',
  },
  {
    name: 'em_note',
    version: 131074,
    sha256: '58bd95795fd711379de18e13084112069ea048a88e095052001bca279fdb8a4e',
  },
  {
    name: 'em_note',
    version: 131073,
    sha256: '1694c7df3333180e9ee93cf533729604472c425f3c0ffb9121534ed000190695',
  },
  {
    name: 'em_notice',
    version: 131073,
    sha256: 'fa95fceeb172bd53894154f26820f0691f8d304613e9c432ad11b0b5e212fe03',
  },
  {
    name: 'em_oko',
    version: 131073,
    sha256: '1972b79a62760a6c4bbd28cc2c0f09d15f95b2ae6c52f789ed896a56287ec035',
  },
  {
    name: 'em_question',
    version: 131074,
    sha256: 'de9de8d2b26be6e1896dd4d078eac461778cd15fe019497f5bf1cb240cbe741e',
  },
  {
    name: 'em_question',
    version: 131073,
    sha256: 'f9c6468d0196fe58533b0a35a109f5c4a3ecc66b4775ac396c334cd180861a82',
  },
  {
    name: 'em_question_a',
    version: 131074,
    sha256: '3a412a08bf5e94e50cff7302af620574da7e6503d4d8a039087ad744a7b09594',
  },
  {
    name: 'em_shy',
    version: 131074,
    sha256: '39bf02953903ad0b7e3e94e2af8eab6d41c4ef7869bfae98ac831551603cfbca',
  },
  {
    name: 'em_shy',
    version: 131074,
    sha256: '7e09ed099d21312bb0c61e25e676a40f0221f2074aca6e31c4c4de814af795db',
    variant: 'em-shy-no-offset',
  },
  {
    name: 'em_sigh',
    version: 131073,
    sha256: 'afc0eb43679ca0fb1c9456b0a437f62eb562b0499ad00fe8854ffd7b85c031d4',
  },
  {
    name: 'em_silent',
    version: 131074,
    sha256: 'd369d7d50dcee6516407f3ad8f2257fe17c8388b1cdb924663827c1dc422ffe0',
  },
  {
    name: 'em_suprise',
    version: 131073,
    sha256: '96d268e1876c6f9dd4fb6578632f3f05f7271a7143657c81dea06c626803f33c',
  },
  {
    name: 'em_sweat',
    version: 131074,
    sha256: 'cb791b30afea7024ca4ef833a23977d2913edfa7a7cd630bb05c5a64b13e44b8',
  },
  {
    name: 'em_sweat',
    version: 131073,
    sha256: 'f4d7ac621f9caa492842163251111522ce79243f1d84b62e3b3f6b504f3ebd3d',
  },
  {
    name: 'filmnoise',
    version: 131073,
    sha256: '7aff22d2b0389c32cfa6c4edd06e3ab43d4ce5f30a53c27f933f73dba9bb2da8',
  },
  {
    name: 'kirakira',
    version: 131073,
    sha256: '7b868e2a1ba46620337aeef5038df7dc4c61c4c5d86787e3483bd6546d6b0dd1',
  },
  {
    name: 'ohanaburst',
    version: 131073,
    sha256: 'edc067e7cd7051920bba27b51df38d4d0b396a8d641dd69bc9513b0778da3369',
  },
  {
    name: 'rain',
    version: 131073,
    sha256: '6ab38b54395c896d3e07dbee014bb5d3aa95d0e2d3f26c9b70aaf976e1d1c256',
  },
  {
    name: 'warukira',
    version: 131073,
    sha256: 'aaddc494561e30df9056908a162009b3879982a26b44049f36ae57ab70649948',
  },
  {
    name: 'ring',
    version: 131074,
    sha256: '1bab19a92effece581e665a6a39c338a3829c070d10d18d3905dda7a23925a3a',
  },
  {
    name: 'wc_mirror',
    version: 131074,
    sha256: 'd0d41a95f6a7eaf2f9fd470867ed14a87f162b8c8e0ac32f7ea33ae5fde20726',
  },
  {
    name: 'wc_prism',
    version: 131074,
    sha256: '8b8bbe1635eb4993cbe24c280586a187fd50946b5a3c5be8e7d4abd9482ef1a4',
  },
  {
    name: 'wc_thunder',
    version: 131074,
    sha256: 'd27cab387eeb841b122f2a99870b87ed05aa465d4dddf68cb8d3a10328a06e71',
  },
  {
    name: 'wc_dark',
    version: 131073,
    sha256: 'fa9e19b5ae623f3fe83f7b93c2afb467ad7574d0e5a610c925ee34d03e2d4186',
  },
  {
    name: 'wc_aoi',
    version: 131074,
    sha256: '1bab19a92effece581e665a6a39c338a3829c070d10d18d3905dda7a23925a3a',
  },
  {
    name: 'steam',
    version: 131073,
    sha256: '940362f102707ae6098ea8517d1f7940e6499dbf62e9369050100b5158e989bd',
  },
  {
    name: 'steam',
    version: 131074,
    sha256: '5265655bec679ebf7e6537b93e44ff52d3aa7f3a147e80318fb036c21862a334',
    variant: 'wc-steam',
  },
  {
    name: 'wc_roundy',
    version: 131073,
    sha256: '33f5204837d4cfb92bb6c5d52ff94ed956e1600fd5f96a2b6b8a43c0bb921e4a',
  },
  {
    name: 'wc_roundz',
    version: 131073,
    sha256: '8a15830795d59628ea2228d2f1e9a8b9ce8238eba87c45490f92c2ec451d7277',
  },
  {
    name: 'wc_slash',
    version: 131074,
    sha256: '567d5cf7e75b897451cb085187da24b98f6150f3da755d5e952b293beec5bc0f',
  },
  {
    name: 'wc_steam',
    version: 131074,
    sha256: '5265655bec679ebf7e6537b93e44ff52d3aa7f3a147e80318fb036c21862a334',
  },
  {
    name: 's_080103',
    version: 131073,
    sha256: '5ba106cbf4d823e7a5b0d8809f289271c03d9bdac47285198e67944691dcbe88',
  },
  {
    name: 's_080102',
    version: 131073,
    sha256: '51839a9d998b29c1700131a7dd5380eabd3402dea6045f928a36019288f31918',
  },
  {
    name: 's_040102',
    version: 131073,
    sha256: '37e24660497c4a3959147bfdd66af5372f439e13544887c69c7100cedaaa0f09',
  },
  {
    name: 'o_150102',
    version: 131073,
    sha256: '34be97b7b052bbdfa67dd70bf48e5c79d386cc1e22e69410bc1a8671aa87ff07',
  },
  {
    name: 's_040101',
    version: 131073,
    sha256: '2794bd1ae6deb7c7eeeddf4c54bf5864919bd1f3515730f03786b42d851daa72',
  },
  {
    name: 'erase',
    version: 131073,
    sha256: '9b4eecb872ff8fe89795e470696de27a7750c34b06a7d0687025a75e6da2d13c',
  },
  {
    name: 's_040103',
    version: 131073,
    sha256: 'edfeadddb51cfa123a75010ad601eacdb68630cde36bb67fa9c60653d452ba0e',
  },
  {
    name: 's_080107',
    version: 131073,
    sha256: 'cf89ee777749a2c2283fda0de8f2c17b00c6c0f14d322fc2bb48c5d60890c989',
  },
  {
    name: 's_020402',
    version: 131073,
    sha256: '8b0d66e708a5d55dafd409837f7b75b08e888a38282fcf7f65ed050ab2d6df7d',
  },
  {
    name: 'a_080102',
    version: 131073,
    sha256: '495af92e38378bc20c094cf2e05163c0d133a2c71180f05d13940a94106f0ea2',
  },
  {
    name: 'a_080101',
    version: 131073,
    sha256: 'f26ada1fbe2b9fdd43e5def7621b117b02d6c2be381b1c57d0c1e29231ef7ba7',
  },
  {
    name: 'o_150101',
    version: 131073,
    sha256: '1c336dd230bf4d48c5ea2c32427bb43d5dc91dbc21de7ec132f139f96b385e1d',
  },
  {
    name: 'energy',
    version: 131074,
    sha256: '5ce2689feaec351bb633bf02ac0387b2f57a5a9f3e334090d73b53752c99c9be',
  },
  {
    name: 'wc_energy',
    version: 131074,
    sha256: '5ce2689feaec351bb633bf02ac0387b2f57a5a9f3e334090d73b53752c99c9be',
  },
  {
    name: 'dark_tri',
    version: 131074,
    sha256: 'bddb1bf517e00dd04625b2f312eb3b7a085b51f65342e710e37348dc5d5ec5d4',
  },
  {
    name: 'digi',
    version: 131074,
    sha256: 'e2a6044a983c3074dd75bb8fe2bd0884f2d7e6b691524adbb4e4812be86850cc',
  },
  {
    name: 'digiring',
    version: 131074,
    sha256: '418b15c6971f19ee8abeabc7870b3347609ee694b0b0f9b7a4ef382400e0a3cb',
  },
  {
    name: 'protect',
    version: 131074,
    sha256: '83eda4dc223d074bd8411bbb0e06ac0f06430b03016fc118190870d87f2e7970',
  },
  {
    name: 'radiate',
    version: 131074,
    sha256: '734ab4e40be8d972cce301f614c203cbe7cdab23ba00d76d9100261f353564f3',
  },
  {
    name: 'rotbg',
    version: 0x20002,
    sha256: '037f059afeac87a0974ebdacd023df7b96591f6567fbb93b28c1da22db58491c',
  },
  {
    name: 'fall',
    version: 0x20002,
    sha256: 'fe8881db32deb4d0ccda007cdecbafb01b7c9df3fcbae2cea49ab3201358492a',
  },
  {
    name: 'invisi',
    version: 0x20001,
    sha256: 'd2c40530d72c1cbdb152582af6c353bb8f129b57b9f9a3e4000edae1f881005e',
  },
  {
    name: 'bubble',
    version: 0x20002,
    sha256: '1844f74fc147efc8a6ba37232cbfc65bca35f66fe8564ba8f6e19720233ce11f',
  },
  {
    name: 'heart',
    version: 0x20002,
    sha256: '29daedaadbd055e3242c985a1e784a2fb07bd345f4a593de4816e29c14711af6',
  },
  {
    name: 'firebase3',
    version: 0x20001,
    sha256: '3c9e37cf4d806a7f72c1bd839bce9f41646519d8796449485d1049849ced1a88',
  },
  {
    name: 'firebase4',
    version: 0x20001,
    sha256: '999020d2a82d9271333f62579b9588b8138e8857f6607f49d00c1acfdc8be3eb',
  },
  {
    name: 'message',
    version: 0x20001,
    sha256: '16f22f4b6c79b5e9ad9c170de44706838946403f770e5fcb8544119bc85fd5a3',
  },
  {
    name: 'arrow',
    version: 0x20002,
    sha256: '4ee128491413bd59e21d91ccede4674bc2380d7a5a616c0e377a69534d4cc9b4',
  },
  {
    name: 'text01',
    version: 0x20002,
    sha256: '4ac0ed356b4bf5be68191d3d66b78bffb39df4454d13fa3070395ceb74668cfe',
  },
  {
    name: 'wc_rotbg',
    version: 0x20002,
    sha256: '037f059afeac87a0974ebdacd023df7b96591f6567fbb93b28c1da22db58491c',
  },
  {
    name: 'wc_fall',
    version: 0x20002,
    sha256: 'fe8881db32deb4d0ccda007cdecbafb01b7c9df3fcbae2cea49ab3201358492a',
  },
  {
    name: 'wc_invisi',
    version: 0x20001,
    sha256: 'd2c40530d72c1cbdb152582af6c353bb8f129b57b9f9a3e4000edae1f881005e',
  },
  {
    name: 'wc_bubble',
    version: 0x20002,
    sha256: '1844f74fc147efc8a6ba37232cbfc65bca35f66fe8564ba8f6e19720233ce11f',
  },
  {
    name: 'wc_heart',
    version: 0x20002,
    sha256: '29daedaadbd055e3242c985a1e784a2fb07bd345f4a593de4816e29c14711af6',
  },
  {
    name: 'wc_firebase3',
    version: 0x20001,
    sha256: '3c9e37cf4d806a7f72c1bd839bce9f41646519d8796449485d1049849ced1a88',
  },
  {
    name: 'wc_firebase4',
    version: 0x20001,
    sha256: '999020d2a82d9271333f62579b9588b8138e8857f6607f49d00c1acfdc8be3eb',
  },
  {
    name: 'wc_message',
    version: 0x20001,
    sha256: '16f22f4b6c79b5e9ad9c170de44706838946403f770e5fcb8544119bc85fd5a3',
  },
  {
    name: 'wc_arrow',
    version: 0x20002,
    sha256: '4ee128491413bd59e21d91ccede4674bc2380d7a5a616c0e377a69534d4cc9b4',
  },
  {
    name: 'wc_text01',
    version: 0x20002,
    sha256: '4ac0ed356b4bf5be68191d3d66b78bffb39df4454d13fa3070395ceb74668cfe',
  },
  {
    name: 'a_photon',
    version: 0x20001,
    sha256: '6178d2dc4deff9517253d4bc0fcc7eb477d6b8051e0b9bb3576dc85bd5f04cc9',
    variant: 'photon-oneshot',
  },
  {
    name: 'ice',
    version: 0x20001,
    sha256: '4544d0f5ed4128712b60d3148010b6a427fbdfe25b61dc2db18c3911a69c270a',
    variant: 'ice-always-additive',
  },
  {
    name: 's_080103',
    version: 0x20001,
    sha256: '7a453868fcda12e698390904746f0acf223df75eaa44ed26768970b0ed3578ff',
    variant: 's-080103-inset-uv',
  },
  {
    name: 'rain',
    version: 0x20000,
    sha256: '2c85d6fcdbe2ff46b96579dd20d90b90321b51bdd2816d92e076ca6bf5772321',
    variant: 'rain-v2.0',
  },
  {
    name: 'rain',
    version: 0x20000,
    sha256: '85cd9abde12a2a580051cbc2c008fb62933f61e1571b1ba8a510af90017aba0f',
    variant: 'rain-v2.0',
  },
  {
    name: 'steam',
    version: 0x20001,
    sha256: 'dea3f0313a42e371485676033102aa37c3caeae97bd3300c62bee151ec49064a',
  },
  {
    name: 'steam',
    version: 0x20001,
    sha256: 'ad564d7eb6ed6ac271dd5f8dfd0bbf1e0ada699a87f54c671cd9194fde6faedc',
  },
]);
